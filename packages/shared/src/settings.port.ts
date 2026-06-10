/**
 * Configuração do Sistema — ajustes operacionais globais editáveis pela UI
 * por administradores, sem redeploy. Valores ausentes caem no padrão de fábrica.
 */

export type SettingKey = 'debounce_window_ms';

export interface SettingDefinition {
  key: SettingKey;
  label: string;
  description: string;
  defaultValue: number;
  min: number;
  max: number;
}

export const SETTING_DEFINITIONS: Record<SettingKey, SettingDefinition> = {
  debounce_window_ms: {
    key: 'debounce_window_ms',
    label: 'Janela de Espera',
    description:
      'Tempo de silêncio (ms) que o sistema aguarda antes de a IA responder, agregando mensagens enviadas em sequência.',
    defaultValue: 3000,
    min: 1000,
    max: 30000,
  },
};

export interface SystemSettingView extends SettingDefinition {
  value: number;
}

export interface SettingsPort {
  getNumber(key: SettingKey): Promise<number>;
  setNumber(key: SettingKey, value: number): Promise<void>;
  list(): Promise<SystemSettingView[]>;
}
