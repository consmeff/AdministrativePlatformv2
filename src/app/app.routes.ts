import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { permissionGuard } from './guards/permission.guard';
import {
  APP_PERMISSIONS,
  EXPENSE_VIEW_PERMISSIONS,
  INCOME_VIEW_PERMISSIONS,
  EXEAT_PERMISSIONS,
  HOSTEL_VIEW_PERMISSIONS,
  ROLL_CALL_MODULE_PERMISSIONS,
  ROLL_CALL_VIEW_PERMISSIONS,
  STAFF_VIEW_PERMISSIONS,
  STUDENT_VIEW_PERMISSIONS,
} from './constants/permissions.constants';
import { PermissionService } from './services/permission.service';

/**
 * Night roll call (angular-roll-call-guide.md). Each page has its own
 * permission; the module itself opens for any of them.
 */
function rollCallRoutes(): Routes {
  return [
    {
      // Land on the first page the user may open; enrollment staff often
      // hold only the enrollment permission.
      path: '',
      pathMatch: 'full',
      redirectTo: () => {
        const permissions = inject(PermissionService);
        if (permissions.hasAny(ROLL_CALL_VIEW_PERMISSIONS)) {
          return 'sessions';
        }
        if (permissions.has(APP_PERMISSIONS.ENROLL_STUDENT_FINGERPRINTS)) {
          return 'enrollment';
        }
        return 'reports';
      },
    },
    {
      path: 'sessions',
      canActivate: [permissionGuard],
      data: { permissions: ROLL_CALL_VIEW_PERMISSIONS },
      loadComponent: () =>
        import('./pages/roll-call/roll-calls/roll-calls.component').then(
          (m) => m.RollCallsComponent,
        ),
    },
    {
      path: 'sessions/:id',
      canActivate: [permissionGuard],
      data: { permissions: ROLL_CALL_VIEW_PERMISSIONS },
      loadComponent: () =>
        import('./pages/roll-call/session/roll-call-session.component').then(
          (m) => m.RollCallSessionComponent,
        ),
    },
    {
      path: 'enrollment',
      canActivate: [permissionGuard],
      data: { permissions: [APP_PERMISSIONS.ENROLL_STUDENT_FINGERPRINTS] },
      loadComponent: () =>
        import('./pages/roll-call/enrollment/fingerprint-enrollment.component').then(
          (m) => m.FingerprintEnrollmentComponent,
        ),
    },
    {
      path: 'reports',
      canActivate: [permissionGuard],
      data: { permissions: [APP_PERMISSIONS.VIEW_NIGHT_ROLL_CALL_REPORTS] },
      loadComponent: () =>
        import('./pages/roll-call/reports/roll-call-reports.component').then(
          (m) => m.RollCallReportsComponent,
        ),
    },
    {
      path: 'stations',
      canActivate: [permissionGuard],
      data: { permissions: [APP_PERMISSIONS.MANAGE_NIGHT_ROLL_CALL] },
      loadComponent: () =>
        import('./pages/roll-call/stations/stations.component').then(
          (m) => m.StationsComponent,
        ),
    },
  ];
}

/** Pages the Board and Provost portals both have. */
function executiveRoutes(): Routes {
  return [
    { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
    {
      path: 'dashboard',
      loadComponent: () =>
        import('./pages/executive/executive-dashboard/executive-dashboard.component').then(
          (m) => m.ExecutiveDashboardComponent,
        ),
    },
    {
      // Read-only income history: the payment records page has no
      // mutating actions, only view and receipt download.
      path: 'income',
      canActivate: [permissionGuard],
      data: { permissions: INCOME_VIEW_PERMISSIONS },
      loadComponent: () =>
        import('./pages/payment-record/payment-record.component').then(
          (m) => m.PaymentRecordComponent,
        ),
    },
    {
      path: 'expenses',
      canActivate: [permissionGuard],
      data: { permissions: EXPENSE_VIEW_PERMISSIONS },
      loadComponent: () =>
        import('./pages/executive/expenses/expenses.component').then(
          (m) => m.ExpensesComponent,
        ),
    },
    {
      path: 'students',
      canActivate: [permissionGuard],
      data: { permissions: STUDENT_VIEW_PERMISSIONS },
      loadComponent: () =>
        import('./pages/executive/students/student-list.component').then(
          (m) => m.StudentListComponent,
        ),
    },
  ];
}

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'auth/login',
    pathMatch: 'full',
  },
  {
    path: 'auth/login',
    loadComponent: () =>
      import('./auth/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'pages',
    loadComponent: () =>
      import('./layout/admin-layout/admin-layout.component').then(
        (m) => m.AdminLayoutComponent,
      ),
    children: [
      {
        path: 'hod',
        children: [
          { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
          {
            path: 'dashboard',
            loadComponent: () =>
              import('./pages/hod/hod-dashboard/hod-dashboard.component').then(
                (m) => m.HodDashboardComponent,
              ),
          },
          {
            path: 'my-courses',
            loadComponent: () =>
              import('./pages/lecturer/lecturer-my-courses/lecturer-my-courses.component').then(
                (m) => m.LecturerMyCoursesComponent,
              ),
          },
          {
            path: 'my-courses/:courseId',
            loadComponent: () =>
              import('./pages/lecturer/lecturer-course-details/lecturer-course-details.component').then(
                (m) => m.LecturerCourseDetailsComponent,
              ),
          },
          {
            path: 'my-courses/:courseId/upload',
            loadComponent: () =>
              import('./pages/lecturer/lecturer-course-upload/lecturer-course-upload.component').then(
                (m) => m.LecturerCourseUploadComponent,
              ),
          },
          {
            path: 'profile',
            loadComponent: () =>
              import('./pages/lecturer/lecturer-profile/lecturer-profile.component').then(
                (m) => m.LecturerProfileComponent,
              ),
          },
          {
            path: 'overview',
            loadComponent: () =>
              import('./pages/hod/hod-overview/hod-overview.component').then(
                (m) => m.HodOverviewComponent,
              ),
          },
          {
            path: 'verification/course-reg',
            loadComponent: () =>
              import('./pages/hod/verification/course-registration-review/hod-course-registration-review.component').then(
                (m) => m.HodCourseRegistrationReviewComponent,
              ),
          },
          {
            path: 'verification/documents',
            loadComponent: () =>
              import('./pages/hod/verification/document-verification/hod-document-verification.component').then(
                (m) => m.HodDocumentVerificationComponent,
              ),
          },
          {
            path: 'result-review',
            loadComponent: () =>
              import('./pages/hod/result-review/hod-result-review.component').then(
                (m) => m.HodResultReviewComponent,
              ),
          },
          {
            path: 'students-record',
            loadComponent: () =>
              import('./pages/hod/students-record/hod-students-record.component').then(
                (m) => m.HodStudentsRecordComponent,
              ),
          },
          {
            path: 'lecturers',
            loadComponent: () =>
              import('./pages/hod/lecturers/hod-lecturers.component').then(
                (m) => m.HodLecturersComponent,
              ),
          },
          {
            path: 'lecturers/assign-courses',
            loadComponent: () =>
              import('./pages/hod/lecturers/assign-courses/hod-assign-courses.component').then(
                (m) => m.HodAssignCoursesComponent,
              ),
          },
          {
            path: 'courses',
            loadComponent: () =>
              import('./pages/hod/courses/hod-courses.component').then(
                (m) => m.HodCoursesComponent,
              ),
          },
          {
            path: 'courses/setup',
            loadComponent: () =>
              import('./pages/hod/courses/setup/hod-course-setup.component').then(
                (m) => m.HodCourseSetupComponent,
              ),
          },
        ],
      },
      {
        path: 'lecturer',
        children: [
          { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
          {
            path: 'dashboard',
            loadComponent: () =>
              import('./pages/lecturer/lecturer-dashboard/lecturer-dashboard.component').then(
                (m) => m.LecturerDashboardComponent,
              ),
          },
          {
            path: 'my-courses',
            loadComponent: () =>
              import('./pages/lecturer/lecturer-my-courses/lecturer-my-courses.component').then(
                (m) => m.LecturerMyCoursesComponent,
              ),
          },
          {
            path: 'my-courses/:courseId',
            loadComponent: () =>
              import('./pages/lecturer/lecturer-course-details/lecturer-course-details.component').then(
                (m) => m.LecturerCourseDetailsComponent,
              ),
          },
          {
            path: 'my-courses/:courseId/upload',
            loadComponent: () =>
              import('./pages/lecturer/lecturer-course-upload/lecturer-course-upload.component').then(
                (m) => m.LecturerCourseUploadComponent,
              ),
          },
          {
            path: 'profile',
            loadComponent: () =>
              import('./pages/lecturer/lecturer-profile/lecturer-profile.component').then(
                (m) => m.LecturerProfileComponent,
              ),
          },
        ],
      },
      {
        path: 'board',
        children: executiveRoutes(),
      },
      {
        // The provost also uses the admin pages (/pages/applicants, …);
        // the sidebar keeps them in the provost menu.
        path: 'provost',
        children: [
          ...executiveRoutes(),
          {
            path: 'staff',
            canActivate: [permissionGuard],
            data: { permissions: STAFF_VIEW_PERMISSIONS },
            loadComponent: () =>
              import('./pages/executive/staff/staff-management.component').then(
                (m) => m.StaffManagementComponent,
              ),
          },
        ],
      },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./pages/dashboard/dashboard.component').then(
            (m) => m.DashboardComponent,
          ),
      },
      {
        path: 'admissions',
        canActivate: [permissionGuard],
        data: {
          permissions: [
            APP_PERMISSIONS.MANAGE_APPLICANTS,
            APP_PERMISSIONS.VIEW_APPLICANTS,
          ],
        },
        loadComponent: () =>
          import('./pages/admissions/admissions.component').then(
            (m) => m.AdmissionsComponent,
          ),
      },
      {
        path: 'payment-records',
        canActivate: [permissionGuard],
        data: {
          permissions: [
            APP_PERMISSIONS.MANAGE_FEES,
            APP_PERMISSIONS.MANAGE_APPLICATION_FEES_MANUALLY,
          ],
        },
        loadComponent: () =>
          import('./pages/payment-record/payment-record.component').then(
            (m) => m.PaymentRecordComponent,
          ),
      },
      {
        path: 'hostels',
        canActivate: [permissionGuard],
        data: { permissions: HOSTEL_VIEW_PERMISSIONS },
        children: [
          { path: '', redirectTo: 'halls', pathMatch: 'full' },
          {
            path: 'halls',
            loadComponent: () =>
              import('./pages/hostels/halls/halls.component').then(
                (m) => m.HallsComponent,
              ),
          },
          {
            path: 'halls/:id',
            loadComponent: () =>
              import('./pages/hostels/hall-detail/hall-detail.component').then(
                (m) => m.HallDetailComponent,
              ),
          },
          {
            path: 'allocations',
            loadComponent: () =>
              import('./pages/hostels/allocations/allocations.component').then(
                (m) => m.AllocationsComponent,
              ),
          },
          {
            path: 'reallocations',
            loadComponent: () =>
              import('./pages/hostels/reallocations/reallocations.component').then(
                (m) => m.ReallocationsComponent,
              ),
          },
          {
            path: 'uploads',
            canActivate: [permissionGuard],
            data: { permissions: [APP_PERMISSIONS.MANAGE_HOSTELS] },
            loadComponent: () =>
              import('./pages/hostels/uploads/hostel-uploads.component').then(
                (m) => m.HostelUploadsComponent,
              ),
          },
          {
            path: 'random',
            canActivate: [permissionGuard],
            data: { permissions: [APP_PERMISSIONS.MANAGE_HOSTELS] },
            loadComponent: () =>
              import('./pages/hostels/random/random-assign.component').then(
                (m) => m.RandomAssignComponent,
              ),
          },
        ],
      },
      {
        path: 'exeats',
        canActivate: [permissionGuard],
        data: { permissions: EXEAT_PERMISSIONS },
        loadComponent: () =>
          import('./pages/exeats/exeats.component').then(
            (m) => m.ExeatsComponent,
          ),
      },
      {
        path: 'roll-call',
        canActivate: [permissionGuard],
        data: { permissions: ROLL_CALL_MODULE_PERMISSIONS },
        children: rollCallRoutes(),
      },
      {
        path: 'exam-management',
        redirectTo: 'payment-records',
        pathMatch: 'full',
      },
      {
        path: 'applicants',
        canActivate: [permissionGuard],
        data: {
          permissions: [
            APP_PERMISSIONS.VIEW_APPLICANTS,
            APP_PERMISSIONS.VIEW_APPLICATIONS,
            APP_PERMISSIONS.MANAGE_APPLICANTS,
          ],
        },
        loadComponent: () =>
          import('./pages/applicants/applicants.component').then(
            (m) => m.ApplicantsComponent,
          ),
        children: [
          { path: '', redirectTo: 'applicantlist', pathMatch: 'full' },
          {
            path: 'applicantlist',
            loadComponent: () =>
              import('./pages/applicants/applicantlists/applicantlists.component').then(
                (m) => m.ApplicantlistsComponent,
              ),
          },
          {
            path: 'applicantdetail/:appno',
            loadComponent: () =>
              import('./pages/applicants/applicantdetail/applicantdetail.component').then(
                (m) => m.ApplicantdetailComponent,
              ),
          },
        ],
      },
    ],
  },
];
