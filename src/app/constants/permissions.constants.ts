/**
 * Registry of every permission the backend can return on the login payload.
 * Values must match the backend strings exactly; comparisons are
 * case-insensitive so the mixed casing the API uses ("Manage Departments"
 * vs "Manage locations") cannot cause a silent mismatch.
 */
export const APP_PERMISSIONS = {
  MANAGE_APPLICATION_FEES_MANUALLY: 'Manage Application Fees manually',
  MANAGE_APPLICANTS: 'Manage applicants',
  VIEW_APPLICANTS: 'View applicants',
  CREATE_UPDATE_APPLICATIONS: 'Create/Update applications',
  DELETE_APPLICATIONS: 'Delete applications',
  VIEW_APPLICATIONS: 'View applications',
  CREATE_ROLES: 'Create roles',
  DELETE_ROLES: 'Delete roles',
  UPDATE_ROLES: 'Update roles',
  VIEW_ROLES: 'View roles',
  MANAGE_DEPARTMENTS: 'Manage Departments',
  MANAGE_FEES: 'Manage Fees',
  MANAGE_LEVELS: 'Manage Levels',
  MANAGE_PROGRAMS: 'Manage Programs',
  MANAGE_LOCATIONS: 'Manage locations',
  MANAGE_SESSIONS: 'Manage sessions',
  ACTIVATE_USER_ACCOUNT: 'Activate user account',
  CHANGE_USER_PASSWORD: 'Change user password',
  CREATE_USERS: 'Create users',
  DELETE_USERS: 'Delete users',
  RESET_USER_PASSWORD: 'Reset user password',
  UPDATE_USERS: 'Update users',
  VIEW_USERS: 'View users',
  // Proposed for the Board/Provost portals — not yet issued by the backend.
  // Rename here if the backend settles on different strings.
  VIEW_PAYMENTS: 'View payments',
  VIEW_EXPENSES: 'View expenses',
  CREATE_EXPENSES: 'Create expenses',
  VIEW_STUDENTS: 'View students',
  // Night roll call (see angular-roll-call-guide.md). Issued once the backend
  // runs `create_default_permissions` and they are added to roles.
  TAKE_NIGHT_ROLL_CALL: 'Take night roll call',
  MANAGE_NIGHT_ROLL_CALL: 'Manage night roll call',
  VIEW_NIGHT_ROLL_CALL_REPORTS: 'View night roll call reports',
  ENROLL_STUDENT_FINGERPRINTS: 'Enroll student fingerprints',
  // Hostels, allocation and exeat (see angular-hostel-guide.md).
  MANAGE_HOSTELS: 'Manage hostels and allocations',
  VIEW_HOSTELS: 'View hostels and allocations',
  APPROVE_EXEATS: 'Approve exeat requests',
  VIEW_EXEATS: 'View exeat requests',
  SIGN_EXEATS: 'Sign students out/in on exeat',
} as const;

/** Read hall, allocation and reallocation lists. */
export const HOSTEL_VIEW_PERMISSIONS: AppPermission[] = [
  APP_PERMISSIONS.MANAGE_HOSTELS,
  APP_PERMISSIONS.VIEW_HOSTELS,
];

/** Any exeat permission opens the exeat screens. */
export const EXEAT_PERMISSIONS: AppPermission[] = [
  APP_PERMISSIONS.APPROVE_EXEATS,
  APP_PERMISSIONS.VIEW_EXEATS,
  APP_PERMISSIONS.SIGN_EXEATS,
];

/** Open, close and scan tonight's roll call. */
export const ROLL_CALL_TAKE_PERMISSIONS: AppPermission[] = [
  APP_PERMISSIONS.TAKE_NIGHT_ROLL_CALL,
  APP_PERMISSIONS.MANAGE_NIGHT_ROLL_CALL,
];

/** Anything that lets the user see roll call lists. */
export const ROLL_CALL_VIEW_PERMISSIONS: AppPermission[] = [
  ...ROLL_CALL_TAKE_PERMISSIONS,
  APP_PERMISSIONS.VIEW_NIGHT_ROLL_CALL_REPORTS,
];

/** Every roll call permission; any one of them shows the module. */
export const ROLL_CALL_MODULE_PERMISSIONS: AppPermission[] = [
  ...ROLL_CALL_VIEW_PERMISSIONS,
  APP_PERMISSIONS.ENROLL_STUDENT_FINGERPRINTS,
];

/** The student list with each student's school-fee position. */
/**
 * Any of these unlocks the student fee list. View payments counts too, because
 * the list is school-fee data and the backend does not issue View students yet.
 */
export const STUDENT_VIEW_PERMISSIONS: AppPermission[] = [
  APP_PERMISSIONS.VIEW_STUDENTS,
  APP_PERMISSIONS.VIEW_PAYMENTS,
];

/** Any of these unlocks the read-only income history. */
export const INCOME_VIEW_PERMISSIONS: AppPermission[] = [
  APP_PERMISSIONS.VIEW_PAYMENTS,
  APP_PERMISSIONS.MANAGE_FEES,
  APP_PERMISSIONS.MANAGE_APPLICATION_FEES_MANUALLY,
];

export const EXPENSE_VIEW_PERMISSIONS: AppPermission[] = [
  APP_PERMISSIONS.VIEW_EXPENSES,
  APP_PERMISSIONS.CREATE_EXPENSES,
];

export const STAFF_VIEW_PERMISSIONS: AppPermission[] = [
  APP_PERMISSIONS.VIEW_USERS,
  APP_PERMISSIONS.CREATE_USERS,
  APP_PERMISSIONS.UPDATE_USERS,
];

export type AppPermission =
  (typeof APP_PERMISSIONS)[keyof typeof APP_PERMISSIONS];

/**
 * Read-only access granted to executive users when the backend sends an
 * empty `permissions` list (it does not issue any for Board/Provost yet).
 * Write access (creating expenses, managing staff or applicants) is left to
 * the backend. Remove once the login payload carries real permissions.
 */
const BOARD_DEFAULT_PERMISSIONS: AppPermission[] = [
  APP_PERMISSIONS.VIEW_PAYMENTS,
  APP_PERMISSIONS.VIEW_EXPENSES,
  APP_PERMISSIONS.VIEW_STUDENTS,
];

const PROVOST_DEFAULT_PERMISSIONS: AppPermission[] = [
  ...BOARD_DEFAULT_PERMISSIONS,
  APP_PERMISSIONS.VIEW_USERS,
  APP_PERMISSIONS.VIEW_APPLICANTS,
  APP_PERMISSIONS.VIEW_APPLICATIONS,
];

/**
 * The night roll call, hostel and exeat modules for admin users while the
 * backend issues no permissions. Admins run these modules, so they get all
 * of them; once real permissions arrive, they replace this.
 */
const ADMIN_DEFAULT_PERMISSIONS: AppPermission[] = [
  ...ROLL_CALL_MODULE_PERMISSIONS,
  ...HOSTEL_VIEW_PERMISSIONS,
  ...EXEAT_PERMISSIONS,
];

/**
 * Fallback permissions for a `user_type`. Matching mirrors
 * PortalContextService: provost is checked before board, and any type that
 * isn't provost, board, HOD or lecturer is an admin.
 */
export function defaultPermissionsForUserType(
  userType: string | null | undefined,
): AppPermission[] {
  const normalized = userType?.toLowerCase().trim() ?? '';
  if (normalized.includes('provost')) {
    return [...PROVOST_DEFAULT_PERMISSIONS];
  }
  if (normalized.includes('board')) {
    return [...BOARD_DEFAULT_PERMISSIONS];
  }
  if (
    !normalized ||
    normalized.includes('hod') ||
    normalized.includes('lecturer')
  ) {
    return [];
  }
  return [...ADMIN_DEFAULT_PERMISSIONS];
}

export const APP_PERMISSION_LIST: AppPermission[] =
  Object.values(APP_PERMISSIONS);

export function normalizePermission(permission: string): string {
  return permission.trim().toLowerCase();
}
