import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { env } from '../config/env.js';
import { AppError } from './errorHandler.js';

export const requireAuth = async (req, _res, next) => {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication required. Provide a Bearer token.', 401, 'UNAUTHORIZED');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError('Authentication token is missing.', 401, 'UNAUTHORIZED');
    }

    if (!env.jwtSecret) {
      throw new AppError('JWT configuration missing on server.', 500, 'AUTH_CONFIG_ERROR');
    }

    let decoded;
    try {
      decoded = jwt.verify(token, env.jwtSecret);
    } catch (err) {
      const message =
        err.name === 'TokenExpiredError'
          ? 'Session expired. Please sign in again.'
          : 'Invalid authentication token.';
      throw new AppError(message, 401, 'INVALID_TOKEN');
    }

    const user = await User.findById(decoded.sub).select('+tokenVersion');
    if (!user) {
      throw new AppError('Account associated with this token no longer exists.', 401, 'UNAUTHORIZED');
    }

    if (typeof decoded.tv !== 'number' || decoded.tv !== user.tokenVersion) {
      throw new AppError('Session has been logged out. Please sign in again.', 401, 'TOKEN_REVOKED');
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
};

export const authorizeRoles = (...allowedRoles) => {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError('You do not have permission to perform this action.', 403, 'FORBIDDEN')
      );
    }
    next();
  };
};
