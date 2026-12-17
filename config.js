// Configuração do sistema de contagem de inventário.
// API_URL: endereço da API no Render (banco Neon). Deixe vazio para o MODO DEMONSTRAÇÃO
// (dados salvos só neste navegador).
window.INV_CONFIG = {
  API_URL: 'https://inventario-alvoar.onrender.com',

  // Nomes que aparecem na tela inicial. Pode trocar por nomes reais depois.
  CONFERENTES: ['Conferente 1', 'Conferente 2'],

  // Armazéns contados
  ARMAZENS: ['FRIO', 'SECO'],

  // Nome que aparece no topo
  EMPRESA: 'Inventário Alvoar'
};
