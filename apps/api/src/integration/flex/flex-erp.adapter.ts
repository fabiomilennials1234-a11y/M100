import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CustomerSummary,
  ErpQueryPort,
  OrderSummary,
  PriceInfo,
  ProductSummary,
  StockInfo,
  VehicleFitment,
} from '@motor100/shared';
import axios from 'axios';
import { FlexAuthSession } from './flex-auth-session';
import { CircuitBreaker } from './circuit-breaker';

/** ERP is on-premise without SLA: bound each call and stop hammering when down. */
const REQUEST_TIMEOUT_MS = 4000;
const BREAKER_THRESHOLD = 5;
const BREAKER_COOLDOWN_MS = 30_000;

/**
 * HTTP adapter over the Flex Smart ERP REST API. ALL Flex idiosyncrasies live
 * here and nowhere else: exact (case-sensitive) endpoint paths and params,
 * per-endpoint date formats, the 2-hop product search (Detalhada → getByIds),
 * and the rule that getAll is never used on the hot path.
 *
 * The circuit breaker is a SINGLE shared instance: a failure in any method
 * (search, stock, price, …) counts toward tripping it, so when the on-premise
 * ERP is down the whole adapter fails fast — intentional.
 *
 * ⚠️ VERIFY before go-live (#51): the auth header is sent as `authToken`
 * (per the doc body text), but the doc is inconsistent (`AuthToken` elsewhere)
 * and the API is case-sensitive. Confirm against the real Flex server.
 */
@Injectable()
export class FlexErpAdapter implements ErpQueryPort {
  private readonly logger = new Logger(FlexErpAdapter.name);
  private readonly baseUrl: string;
  private readonly breaker = new CircuitBreaker({
    threshold: BREAKER_THRESHOLD,
    cooldownMs: BREAKER_COOLDOWN_MS,
  });

  constructor(
    private readonly config: ConfigService,
    private readonly auth: FlexAuthSession,
  ) {
    this.baseUrl = this.config.get<string>('FLEX_BASE_URL') ?? '';
  }

  async searchProducts(
    query: string,
    cdFilial: number,
  ): Promise<ProductSummary[]> {
    const ids = await this.searchProductIds(query);
    if (ids.length === 0) return [];
    return this.getProductsByIds(ids, cdFilial);
  }

  async getCustomerByDocument(cpfCnpj: string): Promise<CustomerSummary | null> {
    const params = new URLSearchParams({ cpfCnpj });
    const data = await this.authedGet(
      `${this.baseUrl}/Cliente/getByCpfCnpj?${params.toString()}`,
    );
    if (!data || typeof data !== 'object' || (data as any).cdCliente == null) {
      return null;
    }
    const c = data as any;
    const telefones = [c.fone, c.fone2, c.celular]
      .filter((t): t is string => typeof t === 'string' && t.trim() !== '');
    return {
      cdCliente: c.cdCliente,
      nome: c.nmCliente ?? '',
      telefones,
      vendedorId: c.cdVendedor ?? null,
    };
  }

  async getStock(idItem: number, cdFilial: number): Promise<StockInfo> {
    // NOTE: the param is `item` (not idItem) — Flex case/name gotcha.
    const params = new URLSearchParams({
      item: String(idItem),
      cdFilial: String(cdFilial),
    });
    const data = (await this.authedGet(
      `${this.baseUrl}/WmsEstoque/consultar?${params.toString()}`,
    )) as any;
    const quantidade = Number(data?.qtDisponivel ?? data?.qtAtual ?? 0) || 0;
    return { idItem, disponivel: quantidade > 0, quantidade };
  }

  async getOrdersByCustomer(cdCliente: number): Promise<OrderSummary[]> {
    // business sends emAberto=false; origem=E (external).
    const params = new URLSearchParams({
      cdCliente: String(cdCliente),
      emAberto: 'false',
      origem: 'E',
    });
    const data = await this.authedGet(
      `${this.baseUrl}/PedidoVenda/buscarPedidosVendaByCliente?${params.toString()}`,
    );
    const rows: any[] = Array.isArray(data) ? data : [];
    return rows.map((r) => ({
      nrPedido: r.nrPedido,
      situacao:
        r.nmSituacao ??
        (r.cdSituacao != null ? `Situação ${r.cdSituacao}` : 'Situação desconhecida'),
      emissao: r.dtEmissao ?? null,
      total: Number(r.vlTotal ?? 0) || 0,
    }));
  }

  /** Hop 1: free-text search → list of idItem. Vehicle/ficha flags must be true. */
  private async searchProductIds(query: string): Promise<number[]> {
    const params = new URLSearchParams({
      consulta: query,
      montadora: '0',
      modelo: '0',
      complemento: '0',
      injecao: '0',
      motor: '0',
      transmissao: '0',
      anoInicial: '0',
      anoFinal: '0',
      considerarInfVeiculo: 'true',
      considerarFichaTecnica: 'true',
    });
    const data = await this.authedGet(
      `${this.baseUrl}/Produto/Detalhada?${params.toString()}`,
    );
    return this.extractIds(data);
  }

  /** Hop 2: hydrate IDs → narrow product DTOs. ids is a repeated param, not CSV. */
  private async getProductsByIds(
    ids: number[],
    cdFilial: number,
  ): Promise<ProductSummary[]> {
    const query = [
      `cdFilial=${cdFilial}`,
      ...ids.map((id) => `ids=${id}`),
    ].join('&');
    const data = await this.authedGet(`${this.baseUrl}/Produto/getByIds?${query}`);
    const rows: any[] = Array.isArray(data) ? data : [];
    return rows.map((r) => ({
      idItem: r.idItem,
      codigo: r.cdItem,
      nome: r.nmItem,
      marca: r.nmMarca,
      temEstoque: Boolean(r.temEstoque),
      unidadeVenda: r.unMedvenda,
    }));
  }

  async getPrice(
    idItem: number,
    cdFilial: number,
    cdCliente?: number,
  ): Promise<PriceInfo> {
    const params = new URLSearchParams({
      filial: String(cdFilial),
      idItem: String(idItem),
      // Flex gotcha: getPrecoItem expects the date in MM/DD/YYYY.
      data: this.todayMMDDYYYY(),
    });
    if (cdCliente != null) {
      params.set('cdCliente', String(cdCliente));
    }
    const data = await this.authedGet(
      `${this.baseUrl}/PrecoProduto/getPrecoItem?${params.toString()}`,
    );
    const row = Array.isArray(data) ? data[0] : data;
    const preco = Number((row as any)?.preco ?? 0) || 0;
    return { idItem, preco, personalizado: cdCliente != null };
  }

  /** Today's date in MM/DD/YYYY, anchored to the business timezone (BRT), not the
   *  server's — avoids off-by-one near UTC midnight. en-US locale yields MM/DD/YYYY. */
  async getProductVehicles(idItem: number): Promise<VehicleFitment[]> {
    // Vehicle applications of a product. Endpoint/shape to confirm against the
    // real Flex (#51); response may be {veiculos:[...]} or a top-level array.
    const params = new URLSearchParams({ id: String(idItem) });
    const data = await this.authedGet(
      `${this.baseUrl}/ProdutoVeiculo/getById?${params.toString()}`,
    );
    const rows: any[] = Array.isArray(data)
      ? data
      : Array.isArray((data as any)?.veiculos)
        ? (data as any).veiculos
        : [];
    const str = (x: unknown): string | null => (x == null ? null : String(x));
    return rows.map((v) => ({
      montadora: v.montadora ?? '',
      modelo: v.modelo ?? '',
      anoInicio: str(v.anoInicio), // Flex may send the year as a number
      anoFim: str(v.anoFim),
      complemento: str(v.complemento),
    }));
  }

  async getProductBarcode(idItem: number): Promise<string[]> {
    const params = new URLSearchParams({ idItem: String(idItem) });
    const data = await this.authedGet(
      `${this.baseUrl}/Produto/getProdutoCodBarrasByItem?${params.toString()}`,
    );
    const rows: any[] = Array.isArray(data) ? data : [];
    return rows
      .map((r) => {
        // Flex may send the barcode as a number; coerce before filtering.
        const c = r?.codigoBarras ?? r?.codBarras ?? r?.gtin;
        return c == null ? '' : String(c);
      })
      .filter((c) => c.trim() !== '');
  }

  async getSellerByCustomer(cdCliente: number): Promise<number | null> {
    const params = new URLSearchParams({ cdCliente: String(cdCliente) });
    const data = await this.authedGet(
      `${this.baseUrl}/Vendedor/getByCliente?${params.toString()}`,
    );
    const row = Array.isArray(data) ? data[0] : data;
    // Coerce: Flex may return cdVendedor as a string; 0/invalid → no seller.
    const cdVendedor = Number((row as any)?.cdVendedor);
    return Number.isFinite(cdVendedor) && cdVendedor > 0 ? cdVendedor : null;
  }

  private todayMMDDYYYY(): string {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  }

  private extractIds(data: unknown): number[] {
    if (!Array.isArray(data)) {
      this.logger.warn(
        `Produto/Detalhada returned a non-array body (got ${typeof data}) — treating as no results`,
      );
      return [];
    }
    return data.filter((x): x is number => typeof x === 'number');
  }

  /**
   * GET with the Flex auth header. Each underlying HTTP attempt goes through the
   * circuit breaker, so a 401 (and any transient failure) counts toward tripping
   * it — intermittent auth instability is not masked by the retry. On a 401 we
   * invalidate the session and retry ONCE with a fresh token, as a separate
   * breaker call (a recovered single 401 then resets the breaker, but repeated
   * 401s accumulate). CircuitOpenError fails fast without touching the ERP.
   */
  private async authedGet(url: string): Promise<unknown> {
    try {
      return await this.breaker.exec(() => this.rawGet(url));
    } catch (error: any) {
      if (error?.response?.status === 401) {
        this.auth.invalidate();
        return this.breaker.exec(() => this.rawGet(url));
      }
      throw error;
    }
  }

  private async rawGet(url: string): Promise<unknown> {
    const { data } = await axios.get(url, {
      headers: { authToken: await this.auth.getToken() },
      timeout: REQUEST_TIMEOUT_MS,
    });
    return data;
  }
}
