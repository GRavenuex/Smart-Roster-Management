import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { LoadingState } from '@/components/common';

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, profile, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="w-full max-w-sm">
          <LoadingState label="Verifying session..." />
        </div>
      </div>
    );
  }

  if (!user || !profile || profile.role !== 'operations_manager') {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}
