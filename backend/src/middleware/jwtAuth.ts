import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger.js';
import { isLocalProfile, userOfToken } from '../services/accountService.js';
import { User } from './auth.js';

/**
 * JWT authentication middleware
 * Verifies JWT token from Authorization header
 * @param req Express request
 * @param res Express response
 * @param next Next function
 */
export const verifyToken = (req: Request, res: Response, next: NextFunction) => {
  // Desktop mode: skip auth entirely in local profile
  if (isLocalProfile()) {
    // Set a mock user for development
    (req as any).user = {
      id: 'dev-user',
      username: 'developer',
      email: 'dev@example.com',
      role: 'admin'
    };
    return next();
  }

  // Get authorization header
  const authHeader = req.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      message: 'Authentication required',
      error: 'Missing or invalid Authorization header'
    });
  }
  
  // Extract token
  const token = authHeader.split(' ')[1];
  
  try {
    (req as any).user = userOfToken(token);
    next();
  } catch (error: any) {
    logger.warn(`JWT verification error: ${error.message}`);
    
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ 
        message: 'Authentication failed',
        error: 'Token expired'
      });
    }
    
    return res.status(401).json({ 
      message: 'Authentication failed',
      error: 'Invalid token'
    });
  }
};

/**
 * Role-based authorization middleware using JWT
 * Checks if the authenticated user has one of the required roles
 * @param allowedRoles Array of allowed roles
 * @returns Middleware function
 */
export const authorizeJwt = (allowedRoles: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    // First verify token
    verifyToken(req, res, (err) => {
      if (err) return next(err);
      
      // Check if user has required role
      const user = (req as any).user as User;
      
      if (!user) {
        return res.status(401).json({ 
          message: 'Authentication required',
          error: 'User not authenticated'
        });
      }
      
      if (!allowedRoles.includes(user.role)) {
        return res.status(403).json({ 
          message: 'Access denied',
          error: 'Insufficient permissions'
        });
      }
      
      next();
    });
  };
};
