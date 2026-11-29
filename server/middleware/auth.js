const jwt = require('jsonwebtoken');
const config = require('../config');
const dbService = require('../services/dbService');
const revocations = require('../services/sessionRevocation');

function generateToken(payload) {
  return jwt.sign(payload, config.jwtSecret, { audience: 'azit-session', expiresIn: '30d', jwtid: require('node:crypto').randomUUID() });
}

function verifySessionToken(token) {
  if(revocations.isRevoked(token)) throw Error('Revoked session');
  const decoded = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  // Legacy customer tokens remain valid until expiry. Recovery/admin JWTs have
  // different audiences and must never authorize customer API requests.
  if (decoded.aud && decoded.aud !== 'azit-session' || decoded.role || typeof decoded.userId !== 'string' || !Number.isSafeInteger(decoded.exp)) throw Error('Invalid session purpose');
  return decoded;
}

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, error: '인증 토큰이 필요합니다.' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = verifySessionToken(token);
    const user = dbService.getUser(decoded.userId);
    if (!user) {
      return res.status(401).json({ success: false, error: '존재하지 않는 사용자 계정입니다.' });
    }
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, error: '유효하지 않거나 만료된 세션 토큰입니다.' });
  }
}

function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = verifySessionToken(token);
    const user = dbService.getUser(decoded.userId);
    if (user) {
      req.user = user;
    }
  } catch (err) {
    // Ignore invalid token in optional mode
  }
  next();
}

module.exports = {
  generateToken,
  requireAuth,
  optionalAuth
};
