import { CommonModule } from '@angular/common';
import { Component, HostListener, inject } from '@angular/core';
import { Params, Router, RouterModule } from '@angular/router';
import { sidebarStateDTO } from '../../model/page.dto';
import { AuthService } from '../../services/auth.service';
import { PortalContextService } from '../../services/portal-context.service';
import { WidgetService } from '../../services/widget.service';
import { PermissionService } from '../../services/permission.service';
import {
  APP_PERMISSIONS,
  AppPermission,
  EXEAT_PERMISSIONS,
  EXPENSE_VIEW_PERMISSIONS,
  HOSTEL_VIEW_PERMISSIONS,
  INCOME_VIEW_PERMISSIONS,
  ROLL_CALL_MODULE_PERMISSIONS,
  ROLL_CALL_VIEW_PERMISSIONS,
  STAFF_VIEW_PERMISSIONS,
  STUDENT_VIEW_PERMISSIONS,
} from '../../constants/permissions.constants';

interface SidebarSubMenuItem {
  label: string;
  route: string;
  queryParams?: Params;
  /** Hidden unless the user holds at least one of these. */
  permissions?: AppPermission[];
}

interface SidebarMenuItem {
  label: string;
  iconClass: string;
  route: string;
  exact?: boolean;
  children?: SidebarSubMenuItem[];
  /** Item is hidden unless the user holds at least one of these. */
  permissions?: AppPermission[];
}

interface SidebarMenuSection {
  title: string | null;
  items: SidebarMenuItem[];
}

const APPLICATIONS_MENU_ITEM: SidebarMenuItem = {
  label: 'Applications',
  iconClass: 'bi bi-people',
  route: '/pages/applicants',
  permissions: [
    APP_PERMISSIONS.VIEW_APPLICANTS,
    APP_PERMISSIONS.VIEW_APPLICATIONS,
    APP_PERMISSIONS.MANAGE_APPLICANTS,
  ],
  children: [
    {
      label: 'OND',
      route: '/pages/applicants',
      queryParams: { programme: 'ond' },
    },
    {
      label: 'HND',
      route: '/pages/applicants',
      queryParams: { programme: 'hnd' },
    },
  ],
};

const ADMISSIONS_MENU_ITEM: SidebarMenuItem = {
  label: 'Admissions',
  iconClass: 'bi bi-card-list',
  route: '/pages/admissions',
  permissions: [
    APP_PERMISSIONS.MANAGE_APPLICANTS,
    APP_PERMISSIONS.VIEW_APPLICANTS,
  ],
  children: [
    {
      label: 'OND',
      route: '/pages/admissions',
      queryParams: { programme: 'ond' },
    },
    {
      label: 'HND',
      route: '/pages/admissions',
      queryParams: { programme: 'hnd' },
    },
  ],
};

const HOSTELS_MENU_ITEM: SidebarMenuItem = {
  label: 'Hostels',
  iconClass: 'bi bi-building',
  route: '/pages/hostels',
  permissions: HOSTEL_VIEW_PERMISSIONS,
  children: [
    { label: 'Halls & Rooms', route: '/pages/hostels/halls' },
    { label: 'Allocations', route: '/pages/hostels/allocations' },
    { label: 'Move Requests', route: '/pages/hostels/reallocations' },
    {
      label: 'Uploads',
      route: '/pages/hostels/uploads',
      permissions: [APP_PERMISSIONS.MANAGE_HOSTELS],
    },
    {
      label: 'Random Assignment',
      route: '/pages/hostels/random',
      permissions: [APP_PERMISSIONS.MANAGE_HOSTELS],
    },
  ],
};

const EXEATS_MENU_ITEM: SidebarMenuItem = {
  label: 'Exeats',
  iconClass: 'bi bi-door-open',
  route: '/pages/exeats',
  permissions: EXEAT_PERMISSIONS,
};

const ROLL_CALL_MENU_ITEM: SidebarMenuItem = {
  label: 'Night Roll Call',
  iconClass: 'bi bi-fingerprint',
  route: '/pages/roll-call',
  permissions: ROLL_CALL_MODULE_PERMISSIONS,
  children: [
    {
      label: 'Roll Calls',
      route: '/pages/roll-call/sessions',
      permissions: ROLL_CALL_VIEW_PERMISSIONS,
    },
    {
      label: 'Enrollment',
      route: '/pages/roll-call/enrollment',
      permissions: [APP_PERMISSIONS.ENROLL_STUDENT_FINGERPRINTS],
    },
    {
      label: 'Reports',
      route: '/pages/roll-call/reports',
      permissions: [APP_PERMISSIONS.VIEW_NIGHT_ROLL_CALL_REPORTS],
    },
    {
      label: 'Stations',
      route: '/pages/roll-call/stations',
      permissions: [APP_PERMISSIONS.MANAGE_NIGHT_ROLL_CALL],
    },
  ],
};

/** Dashboard, income and expenses — shared by the Board and Provost menus. */
function executiveMenuItems(basePath: string): SidebarMenuItem[] {
  return [
    {
      label: 'Dashboard',
      iconClass: 'bi bi-house',
      route: `${basePath}/dashboard`,
      exact: true,
    },
    {
      label: 'Income History',
      iconClass: 'bi bi-graph-up-arrow',
      route: `${basePath}/income`,
      permissions: INCOME_VIEW_PERMISSIONS,
    },
    {
      label: 'Expenses',
      iconClass: 'bi bi-receipt',
      route: `${basePath}/expenses`,
      permissions: EXPENSE_VIEW_PERMISSIONS,
    },
    {
      label: 'Students',
      iconClass: 'bi bi-mortarboard',
      route: `${basePath}/students`,
      permissions: STUDENT_VIEW_PERMISSIONS,
    },
  ];
}

@Component({
  selector: 'app-sidebar',
  imports: [CommonModule, RouterModule],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
})
export class SidebarComponent {
  sidebarVisible = false;
  isMobileViewport = false;
  _widgetService = inject(WidgetService);
  portalContextService = inject(PortalContextService);
  permissionService = inject(PermissionService);
  router = inject(Router);
  private readonly authService = inject(AuthService);
  openGroupRoute: string | null = null;
  readonly adminMenuSections: SidebarMenuSection[] = [
    {
      title: null,
      items: [
        {
          label: 'Dashboard',
          iconClass: 'bi bi-house',
          route: '/pages/dashboard',
          exact: true,
        },
        APPLICATIONS_MENU_ITEM,
        ADMISSIONS_MENU_ITEM,
        {
          label: 'Payment Records',
          iconClass: 'bi bi-wallet2',
          route: '/pages/payment-records',
          permissions: [
            APP_PERMISSIONS.MANAGE_FEES,
            APP_PERMISSIONS.MANAGE_APPLICATION_FEES_MANUALLY,
          ],
        },
        HOSTELS_MENU_ITEM,
        EXEATS_MENU_ITEM,
        ROLL_CALL_MENU_ITEM,
      ],
    },
  ];
  readonly boardMenuSections: SidebarMenuSection[] = [
    { title: 'Board', items: executiveMenuItems('/pages/board') },
  ];
  readonly provostMenuSections: SidebarMenuSection[] = [
    { title: 'Overview', items: executiveMenuItems('/pages/provost') },
    {
      // The admin flow. Payment Records is left out because Income History
      // above is the same page.
      title: 'Administration',
      items: [
        {
          label: 'Admin Dashboard',
          iconClass: 'bi bi-speedometer2',
          route: '/pages/dashboard',
          exact: true,
          permissions: APPLICATIONS_MENU_ITEM.permissions,
        },
        APPLICATIONS_MENU_ITEM,
        ADMISSIONS_MENU_ITEM,
      ],
    },
    {
      title: 'Staff',
      items: [
        {
          label: 'Staff Management',
          iconClass: 'bi bi-person-badge',
          route: '/pages/provost/staff',
          permissions: STAFF_VIEW_PERMISSIONS,
        },
      ],
    },
  ];
  readonly lecturerMenuSections: SidebarMenuSection[] = [
    {
      title: 'Lecturer',
      items: [
        {
          label: 'Dashboard',
          iconClass: 'bi bi-house',
          route: '/pages/lecturer/dashboard',
          exact: true,
        },
        {
          label: 'My Courses',
          iconClass: 'bi bi-journal-text',
          route: '/pages/lecturer/my-courses',
        },
        {
          label: 'Profile',
          iconClass: 'bi bi-person',
          route: '/pages/lecturer/profile',
        },
      ],
    },
  ];
  readonly hodMenuSections: SidebarMenuSection[] = [
    {
      title: 'Lecturer',
      items: [
        {
          label: 'Dashboard',
          iconClass: 'bi bi-house',
          route: '/pages/hod/dashboard',
          exact: true,
        },
        {
          label: 'My Courses',
          iconClass: 'bi bi-journal-text',
          route: '/pages/hod/my-courses',
        },
        {
          label: 'Profile',
          iconClass: 'bi bi-person',
          route: '/pages/hod/profile',
        },
      ],
    },
    {
      title: 'Department',
      items: [
        {
          label: 'Overview',
          iconClass: 'bi bi-grid',
          route: '/pages/hod/overview',
          exact: true,
        },
        {
          label: 'Verification',
          iconClass: 'bi bi-file-earmark-check',
          route: '/pages/hod/verification',
          children: [
            {
              label: 'Course Reg',
              route: '/pages/hod/verification/course-reg',
            },
            {
              label: 'Documents',
              route: '/pages/hod/verification/documents',
            },
          ],
        },
        {
          label: 'Result Review',
          iconClass: 'bi bi-graph-up-arrow',
          route: '/pages/hod/result-review',
        },
        {
          label: 'Students Record',
          iconClass: 'bi bi-clipboard-data',
          route: '/pages/hod/students-record',
        },
        {
          label: 'Lecturers',
          iconClass: 'bi bi-briefcase',
          route: '/pages/hod/lecturers',
        },
        {
          label: 'Courses',
          iconClass: 'bi bi-book',
          route: '/pages/hod/courses',
        },
      ],
    },
  ];

  constructor() {
    this._widgetService.sidebarState$.subscribe((state: sidebarStateDTO) => {
      this.sidebarVisible = state.isvisible;
    });
    this.updateViewportState();
    this.openGroupRoute = this.getDefaultOpenGroup();
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.updateViewportState();
  }

  toggleSidebar() {
    this._widgetService.setSidebarState({ isvisible: !this.sidebarVisible });
  }
  onSidebarHide() {
    this._widgetService.setSidebarState({ isvisible: false });
  }
  close() {
    this._widgetService.setSidebarState({ isvisible: false });
  }

  toggleGroup(item: SidebarMenuItem) {
    if (!item.children?.length) {
      return;
    }
    this.openGroupRoute =
      this.openGroupRoute === item.route ? null : item.route;
  }

  onGroupItemClick(item: SidebarMenuItem): void {
    if (!item.children?.length) {
      return;
    }

    if (!this.sidebarVisible && !this.isMobileViewport) {
      return;
    }

    this.toggleGroup(item);
  }

  onNavigate(): void {
    if (this.isMobileViewport) {
      this.close();
    }
  }

  get isDesktopCollapsed(): boolean {
    return !this.sidebarVisible && !this.isMobileViewport;
  }

  get isMobileDrawerOpen(): boolean {
    return this.isMobileViewport && this.sidebarVisible;
  }

  get activeMenuSections(): SidebarMenuSection[] {
    if (this.portalContextService.isProvostContext()) {
      return this.applyPermissions(this.provostMenuSections);
    }

    if (this.portalContextService.isBoardContext()) {
      return this.applyPermissions(this.boardMenuSections);
    }

    if (this.portalContextService.isHodContext()) {
      return this.applyPermissions(this.hodMenuSections);
    }

    if (this.portalContextService.isLecturerContext()) {
      return this.applyPermissions(this.lecturerMenuSections);
    }

    return this.applyPermissions(this.adminMenuSections);
  }

  private applyPermissions(
    sections: SidebarMenuSection[],
  ): SidebarMenuSection[] {
    return sections
      .map((section) => ({
        ...section,
        items: section.items
          .filter((item) => this.isPermitted(item.permissions))
          .map((item) =>
            item.children
              ? {
                  ...item,
                  children: item.children.filter((child) =>
                    this.isPermitted(child.permissions),
                  ),
                }
              : item,
          ),
      }))
      .filter((section) => section.items.length > 0);
  }

  private isPermitted(permissions: AppPermission[] | undefined): boolean {
    return !permissions || this.permissionService.hasAny(permissions);
  }

  isGroupOpen(item: SidebarMenuItem): boolean {
    if (!item.children?.length) {
      return false;
    }
    return this.openGroupRoute === item.route;
  }

  isRouteActive(route: string): boolean {
    return this.router.url.startsWith(route);
  }

  isSubmenuActive(item: SidebarSubMenuItem): boolean {
    const currentTree = this.router.parseUrl(this.router.url);
    const currentPath = currentTree.root.children['primary']?.segments
      .map((segment) => segment.path)
      .join('/');
    const normalizedCurrentPath = currentPath ? `/${currentPath}` : '';
    const expectedprogramme = item.queryParams?.['programme'];
    const currentprogramme = currentTree.queryParams['programme'];

    if (!normalizedCurrentPath.startsWith(item.route)) {
      return false;
    }
    if (!expectedprogramme) {
      return true;
    }
    return (
      String(currentprogramme ?? '').toLowerCase() ===
      String(expectedprogramme).toLowerCase()
    );
  }

  private getDefaultOpenGroup(): string | null {
    for (const section of this.activeMenuSections) {
      const matched = section.items.find(
        (item) => item.children?.length && this.isRouteActive(item.route),
      );

      if (matched) {
        return matched.route;
      }
    }

    return null;
  }

  private updateViewportState(): void {
    const mobileViewport = window.innerWidth <= 991;
    const viewportChanged = mobileViewport !== this.isMobileViewport;
    this.isMobileViewport = mobileViewport;

    if (mobileViewport && (viewportChanged || this.sidebarVisible)) {
      this._widgetService.setSidebarState({ isvisible: false });
      return;
    }

    if (!mobileViewport && viewportChanged && !this.sidebarVisible) {
      this._widgetService.setSidebarState({ isvisible: true });
    }
  }

  logOut() {
    this.authService.logoutToLogin();
  }
}
