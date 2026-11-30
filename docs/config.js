// Configuración pública (no contiene datos ni secretos).
// Con API_URL vacío la app abre en modo demo con datos inventados.
// La API solo responde a los correos autorizados en la planilla (ALLOWED_EMAILS).
window.CONFIG = {
  // URL de la implementación web de Apps Script (termina en /exec)
  API_URL: 'https://script.google.com/macros/s/AKfycbyFfVBOvDJSCMrfUChHKEC8K9oQp_Cp7dlUxMwGiwcJIemiIIeZwG9KY0CPqS-wRCsQ6w/exec',
  // ID de cliente OAuth de Google Cloud (tipo "Aplicación web")
  CLIENT_ID: '697144942985-a1j2sm4btj6b11faj1bf83e341sjlv08.apps.googleusercontent.com',
  // Quiénes pueden pagar desde una cuenta personal y pedir traspaso
  PERSONAS: ['Zuk', 'Fren'],
  // Medios que se importan automáticamente
  MEDIOS: ['Cta bipersonal', 'TC 4391'],
};
