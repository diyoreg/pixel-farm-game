'use strict';

// Проверка ID-токена Google. Клиент присылает JWT из Google Identity Services,
// сервер сверяет подпись и достаёт стабильный идентификатор sub.

const { OAuth2Client } = require('google-auth-library');

function createGoogleVerifier(clientId) {
  if (!clientId) return null;
  const client = new OAuth2Client(clientId);

  return async function verifyCredential(credential) {
    if (typeof credential !== 'string' || credential.length < 20) {
      throw new Error('Пустой или некорректный токен');
    }
    const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
    const p = ticket.getPayload();
    if (!p || !p.sub) throw new Error('В токене нет sub');
    if (p.email && p.email_verified === false) throw new Error('Почта не подтверждена');

    return {
      sub: p.sub,
      email: p.email || null,
      name: (p.name || p.given_name || 'Фермер').slice(0, 40),
      picture: p.picture || null
    };
  };
}

module.exports = { createGoogleVerifier };
