// Configuración pública (no contiene datos ni secretos).
// Con API_URL vacío la app abre en modo demo con datos inventados.
window.CONFIG = {
  // URL de la implementación web de Apps Script (termina en /exec)
  API_URL: '',
  // ID de cliente OAuth de Google Cloud (tipo "Aplicación web")
  CLIENT_ID: '',
  // Quiénes pueden pagar desde una cuenta personal y pedir traspaso
  PERSONAS: ['Zuk', 'Fren'],
  // Medios que se importan automáticamente
  MEDIOS: ['Cta bipersonal', 'TC 4391'],
};
