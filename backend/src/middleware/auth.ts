import type { NextFunction, Request, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createAnonSupabaseClient,
  createUserSupabaseClient,
} from '../config/supabase.js';
import type { RequestUser, UserRole } from '../types/index.js';
import { AppError } from '../utils/AppError.js';

export interface AuthenticatedRequest extends Request {
  user?: RequestUser;
  accessToken?: string;
  supabase?: SupabaseClient;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication required. Please log in.', 401);
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError('Missing access token.', 401);
    }

    const anonClient = createAnonSupabaseClient();
    const { data: userData, error: userError } = await anonClient.auth.getUser(token);

    if (userError || !userData?.user) {
      throw new AppError('Invalid or expired session. Please log in again.', 401);
    }

    const userClient = createUserSupabaseClient(token);
    const { data: profile, error: profileError } = await userClient
      .from('profiles')
      .select('id, full_name, role')
      .eq('id', userData.user.id)
      .single();

    if (profileError || !profile) {
      throw new AppError(
        'User profile not found. Ensure the operations manager profile is provisioned in Supabase.',
        403
      );
    }

    if (profile.role !== 'operations_manager') {
      throw new AppError(
        'Access denied. Operations manager role is required.',
        403
      );
    }

    req.accessToken = token;
    req.supabase = userClient;
    req.user = {
      id: userData.user.id,
      email: userData.user.email || '',
      fullName: profile.full_name,
      role: profile.role as UserRole,
    };

    next();
  } catch (err) {
    next(err);
  }
}
