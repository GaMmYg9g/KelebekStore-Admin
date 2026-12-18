
// Conexión de KelebekStore-Admin con Supabase

const SUPABASE_URL = "https://vddpsljwxhkfspqagymh.supabase.co";

const SUPABASE_ANON_KEY = "sb_publishable_A-nmAL4Zd3s4SgqfNwv5CA_DP1GSqJ6";

// Crear conexión
const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

// Comprobar que la conexión esté disponible
console.log("KelebekStore Admin: conexión Supabase preparada.");
