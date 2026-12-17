// Configuração do sistema de contagem de inventário.
// Deixe SUPABASE_URL vazio para usar o MODO DEMONSTRAÇÃO (dados salvos só neste navegador).
// Para usar o banco de dados real, crie um projeto no Supabase, rode supabase/schema.sql
// e cole aqui a URL do projeto e a chave "anon public" (Project Settings > API).
// A chave anon é pública por natureza: quem protege os dados são as regras (RLS) do schema.sql.
window.INV_CONFIG = {
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',

  // Nomes que aparecem na tela inicial. Pode trocar por nomes reais depois.
  CONFERENTES: ['Conferente 1', 'Conferente 2'],

  // Armazéns contados
  ARMAZENS: ['FRIO', 'SECO'],

  // Nome que aparece no topo
  EMPRESA: 'Inventário Alvoar'
};
