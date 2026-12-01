export function notFound(req, res) {
  res.status(404).json({ message: `Route introuvable : ${req.method} ${req.originalUrl}` });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  let status = err.status || 500;
  let message = err.message || 'Erreur interne du serveur';
  let details = err.details;

  if (err.name === 'CastError') {
    status = 400;
    message = 'Identifiant invalide';
  } else if (err.name === 'ValidationError' && err.errors) {
    status = 400;
    message = 'Données invalides';
    details = Object.values(err.errors).map((e) => ({ path: e.path, message: e.message }));
  } else if (err.code === 11000) {
    status = 409;
    message = 'Cette valeur existe déjà';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'JSON invalide';
  } else if (err.name === 'MulterError') {
    status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'Le fichier PDF dépasse la limite de 10 Mo.' : 'Le fichier PDF n’a pas pu être reçu.';
  }

  if (status >= 500) {
    console.error(err);
    message = 'Erreur interne du serveur';
    details = undefined;
  }
  res.status(status).json({ message, ...(details ? { details } : {}) });
}
