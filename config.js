// Configuração do sistema de contagem de inventário.
// API_URL: endereço da API no Render (banco Neon). Deixe vazio para o MODO DEMONSTRAÇÃO
// (dados salvos só neste navegador).
window.INV_CONFIG = {
  API_URL: '', // PRÉVIA: modo demonstração (dados só neste navegador). Não fazer merge deste branch.

  // Conferentes e armazéns vêm do servidor (a analista cadastra em Configurações).
  // Estas listas só valem no modo demonstração ou no primeiro acesso sem sinal.
  CONFERENTES: ['Conferente 1', 'Conferente 2'],
  ARMAZENS: ['FRIO', 'SECO'],

  // Nome que aparece no topo
  EMPRESA: 'Inventário Alvoar'
};
