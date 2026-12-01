import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/auth/AuthProvider'
import { HomeRedirect, RequireAuth, RequireRole } from '@/auth/guards'
import { AppLayout } from '@/components/AppLayout'
import { ToastProvider } from '@/components/toast'
import { Card, EmptyState } from '@/components/ui'
import { LoginPage } from '@/pages/LoginPage'
import { SignupPage } from '@/pages/SignupPage'
import { ProfilePage } from '@/pages/ProfilePage'
import { StudentDashboard } from '@/pages/student/StudentDashboard'
import { TopicFormPage } from '@/pages/student/TopicFormPage'
import { MyThesisPage } from '@/pages/student/MyThesisPage'
import { AdminDashboard } from '@/pages/admin/AdminDashboard'
import { TopicReviewPage } from '@/pages/admin/TopicReviewPage'
import { ThesesPage } from '@/pages/admin/ThesesPage'
import { InspectionsPage } from '@/pages/admin/InspectionsPage'
import { ReportPage } from '@/pages/admin/ReportPage'
import { UsersPage } from '@/pages/admin/UsersPage'
import { TeacherDashboard, TeacherStudentsPage } from '@/pages/teacher/TeacherPages'
import { EvaluationFormPage } from '@/pages/teacher/EvaluationFormPage'
import { ReviewerDashboard, ReviewFormPage } from '@/pages/reviewer/ReviewerPages'
import { ThesisDetailPage } from '@/pages/shared/ThesisDetailPage'

function NotFoundPage() {
  return (
    <Card>
      <EmptyState
        title="Хуудас олдсонгүй"
        description="Таны хайсан хуудас байхгүй эсвэл шилжсэн байна."
        action={
          <Link to="/" className="text-sm font-medium text-brand-600 hover:underline">
            Нүүр хуудас руу буцах
          </Link>
        }
      />
    </Card>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route element={<RequireAuth />}>
              <Route element={<AppLayout />}>
                <Route index element={<HomeRedirect />} />
                <Route path="profile" element={<ProfilePage />} />

                <Route element={<RequireRole roles={['student']} />}>
                  <Route path="student" element={<StudentDashboard />} />
                  <Route path="student/topic" element={<TopicFormPage />} />
                  <Route path="student/thesis" element={<MyThesisPage />} />
                </Route>

                <Route element={<RequireRole roles={['admin']} />}>
                  <Route path="admin" element={<AdminDashboard />} />
                  <Route path="admin/topics" element={<TopicReviewPage />} />
                  <Route path="admin/theses" element={<ThesesPage />} />
                  <Route path="admin/theses/:id" element={<ThesisDetailPage />} />
                  <Route path="admin/inspections" element={<InspectionsPage />} />
                  <Route path="admin/report" element={<ReportPage />} />
                  <Route path="admin/users" element={<UsersPage />} />
                </Route>

                <Route element={<RequireRole roles={['teacher']} />}>
                  <Route path="teacher" element={<TeacherDashboard />} />
                  <Route path="teacher/students" element={<TeacherStudentsPage />} />
                </Route>
                <Route element={<RequireRole roles={['teacher', 'admin', 'reviewer']} />}>
                  <Route path="teacher/theses/:id" element={<ThesisDetailPage />} />
                </Route>
                <Route element={<RequireRole roles={['teacher', 'admin']} />}>
                  <Route path="teacher/theses/:id/inspections/:inspectionId" element={<EvaluationFormPage />} />
                </Route>

                <Route element={<RequireRole roles={['reviewer', 'teacher', 'admin']} />}>
                  <Route path="review" element={<ReviewerDashboard />} />
                  <Route path="review/:assignmentId" element={<ReviewFormPage />} />
                </Route>

                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Route>
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
