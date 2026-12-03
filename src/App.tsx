import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/auth/AuthProvider'
import { RequireAuth, RequireRole } from '@/auth/guards'
import { AppLayout } from '@/components/AppLayout'
import { ToastProvider } from '@/components/toast'
import { Card, EmptyState } from '@/components/ui'
import { MANAGER_ROLES, STAFF_ROLES, TEACHER_ROLES } from '@/lib/labels'
import { MetaProvider } from '@/lib/meta'
import { LoginPage, SignupPage } from '@/pages/LoginPage'
import { OrgTopicsPage } from '@/pages/OrgTopicsPage'
import { WelcomePage } from '@/pages/SelfAssessmentPage'
import { ForgotPasswordPage, ResetPasswordPage } from '@/pages/PasswordResetPages'
import { DashboardPage } from '@/pages/DashboardPage'
import { ProfilePage } from '@/pages/ProfilePage'
import { UsersPage } from '@/pages/UsersPage'
import { RegistrationPage, RegistrationsPage } from '@/pages/RegistrationPages'
import { TopicDetailPage, TopicsPage } from '@/pages/TopicsPage'
import { MyThesisPage, ProjectDetailPage, ProjectsPage } from '@/pages/ProjectPages'
import { AssignmentsPage, BoardPage } from '@/pages/AssignmentsPage'
import { WorkPage } from '@/pages/WorkPage'
import { GradebookPage } from '@/pages/GradebookPage'
import { ReviewFormPage, ReviewsPage } from '@/pages/ReviewPages'
import { SettingsPage } from '@/pages/SettingsPage'
import { ChannelPage } from '@/pages/ChannelPage'
import { TeachersPage } from '@/pages/TeachersPage'
import { SchedulePage } from '@/pages/SchedulePage'
import { TasksPage } from '@/pages/TasksPage'
import { CalendarPage } from '@/pages/CalendarPage'
import { NotebookPage } from '@/pages/NotebookPage'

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
            <Route path="/forgot" element={<ForgotPasswordPage />} />
            <Route path="/reset" element={<ResetPasswordPage />} />
            <Route path="/org/:token" element={<OrgTopicsPage />} />
            <Route element={<RequireAuth />}>
              <Route element={<RequireRole roles={['student']} />}>
                <Route path="/welcome" element={<WelcomePage />} />
              </Route>
              <Route
                element={
                  <MetaProvider>
                    <AppLayout />
                  </MetaProvider>
                }
              >
                <Route index element={<DashboardPage />} />
                <Route path="profile" element={<ProfilePage />} />
                <Route path="channel" element={<ChannelPage />} />
                <Route path="calendar" element={<CalendarPage />} />
                <Route path="teachers" element={<TeachersPage />} />
                <Route path="topics" element={<TopicsPage />} />
                <Route path="topics/:id" element={<TopicDetailPage />} />
                <Route path="assignments" element={<AssignmentsPage />} />
                <Route path="work/:projectId/:milestoneId" element={<WorkPage />} />
                <Route path="projects/:id" element={<ProjectDetailPage />} />
                <Route element={<RequireRole roles={['student']} />}>
                  <Route path="registration" element={<RegistrationPage />} />
                  <Route path="my-thesis" element={<MyThesisPage />} />
                </Route>
                <Route element={<RequireRole roles={STAFF_ROLES} />}>
                  <Route path="board/:milestoneId" element={<BoardPage />} />
                  <Route path="notebook" element={<NotebookPage />} />
                  <Route path="projects" element={<ProjectsPage />} />
                  <Route path="reviews" element={<ReviewsPage />} />
                  <Route path="reviews/:projectId" element={<ReviewFormPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                  <Route path="schedule" element={<SchedulePage />} />
                </Route>
                <Route element={<RequireRole roles={TEACHER_ROLES} />}>
                  <Route path="registrations" element={<RegistrationsPage />} />
                  <Route path="gradebook" element={<GradebookPage />} />
                </Route>
                <Route element={<RequireRole roles={MANAGER_ROLES} />}>
                  <Route path="users" element={<UsersPage />} />
                  <Route path="tasks" element={<TasksPage />} />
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
