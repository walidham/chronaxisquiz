export const formatDate = (d) =>
  d ? new Date(d).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

export const DIFFICULTY = { facile: 'Facile', moyen: 'Moyen', difficile: 'Difficile' };
export const LANGUAGES = { fr: 'Français', en: 'English', ar: 'العربية' };
export const STATUS = { lobby: 'En attente', running: 'En cours', ended: 'Terminée' };
