import React, { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StudentLookupPortal } from './components/StudentLookupPortal';
import { TeacherDashboard } from './components/TeacherDashboard';
import { TeacherLoginModal } from './components/TeacherLoginModal';

function PortalShell() {
  const { user, loading } = useAuth();
  const [view, setView] = useState<'student' | 'teacher'>('student');
  const [loginModalOpen, setLoginModalOpen] = useState(false);

  const activeView = view === 'teacher' && user ? 'teacher' : 'student';

  return (
    <>
      {activeView === 'teacher' ? (
        <TeacherDashboard onGoToStudentPortal={() => setView('student')} />
      ) : (
        <StudentLookupPortal
          isTeacherSignedIn={!loading && Boolean(user)}
          onOpenTeacherLogin={() => setLoginModalOpen(true)}
          onGoToTeacherDashboard={() => setView('teacher')}
        />
      )}

      <TeacherLoginModal
        open={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        onSuccess={() => {
          setLoginModalOpen(false);
          setView('teacher');
        }}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PortalShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
