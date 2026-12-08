import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  ChevronRight,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Shield,
  Sun,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { SIDEBAR_NAVIGATION, NavGroup } from '@/components/layout/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useSocketSync } from '@/hooks/useSocket';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import { cn } from '@/utils/cn';
import { formatDateTime } from '@/utils/format';

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  linkUrl?: string | null;
  isRead: boolean;
  createdAt: string;
}

export function AppLayout() {
  useSocketSync();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const logoutLocal = useAuthStore((s) => s.logoutLocal);

  const {
    theme,
    toggleTheme,
    sidebarCollapsed,
    toggleSidebarCollapsed,
    mobileSidebarOpen,
    setMobileSidebarOpen,
  } = useUiStore();

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    dashboard: true,
    contacts: true,
    whatsapp: false,
    email: false,
    campaigns: false,
    automation: false,
    analytics: false,
    team: true,
    integrations: false,
    settings: true,
  });
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotifOpen(false);
        setMobileSidebarOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [setMobileSidebarOpen]);

  const activeBreadcrumb = useMemo(() => {
    for (const group of SIDEBAR_NAVIGATION) {
      const exactChild = group.children?.find((c) => c.path === location.pathname);
      if (exactChild) {
        return { group: group.label, page: exactChild.label };
      }
      if (group.path === '/' && location.pathname === '/') {
        return { group: group.label, page: 'Overview' };
      }
      if (group.path !== '/' && location.pathname.startsWith(group.path)) {
        return { group: group.label, page: null };
      }
    }
    if (location.pathname === '/profile') {
      return { group: 'Account', page: 'Profile & Security' };
    }
    return { group: 'Workspace', page: null };
  }, [location.pathname]);

  const notificationsQuery = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => {
      const res = await apiClient.get<{
        data: NotificationItem[];
        meta?: { unreadCount?: number };
      }>('/notifications?limit=12');
      return {
        items: res.data.data || [],
        unreadCount: res.data.meta?.unreadCount ?? 0,
      };
    },
    enabled: Boolean(user),
  });

  const markReadMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiClient.patch(`/notifications/${id}/read`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      await apiClient.patch('/notifications/read-all');
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const handleLogout = async () => {
    try {
      await apiClient.post('/auth/logout');
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      logoutLocal();
      queryClient.clear();
      navigate('/login');
    }
  };

  const visibleGroups = SIDEBAR_NAVIGATION.filter(
    (g) => !g.permission || hasPermission(g.permission),
  );

  const toggleGroup = (group: NavGroup) => {
    if (sidebarCollapsed) {
      navigate(group.path);
      return;
    }
    setExpandedGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }));
  };

  const renderNavLinks = (isMobile = false) => (
    <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
      {visibleGroups.map((group) => {
        const Icon = group.icon;
        const isActiveGroup =
          group.path === '/'
            ? location.pathname === '/'
            : location.pathname === group.path ||
              group.children?.some((c) => location.pathname === c.path);
        const isExpanded = expandedGroups[group.id] || isActiveGroup;

        const visibleChildren = group.children?.filter(
          (c) => !c.permission || hasPermission(c.permission),
        );

        return (
          <div key={group.id}>
            {visibleChildren && visibleChildren.length > 0 ? (
              <button
                type="button"
                onClick={() => toggleGroup(group)}
                title={sidebarCollapsed && !isMobile ? group.label : undefined}
                className={cn(
                  'group relative flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-all duration-150',
                  isActiveGroup
                    ? 'bg-primary/10 text-primary shadow-sm ring-1 ring-primary/15'
                    : 'text-muted-foreground hover:bg-accent/80 hover:text-foreground',
                )}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={cn(
                      'h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-105',
                      isActiveGroup && 'text-primary',
                    )}
                  />
                  {(!sidebarCollapsed || isMobile) && (
                    <span className="truncate">{group.label}</span>
                  )}
                </span>
                {(!sidebarCollapsed || isMobile) && (
                  <ChevronRight
                    className={cn(
                      'h-3.5 w-3.5 shrink-0 opacity-60 transition-transform duration-200',
                      isExpanded && 'rotate-90 text-primary opacity-90',
                    )}
                  />
                )}
              </button>
            ) : (
              <Link
                to={group.path}
                onClick={() => isMobile && setMobileSidebarOpen(false)}
                title={sidebarCollapsed && !isMobile ? group.label : undefined}
                className={cn(
                  'group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-all duration-150',
                  isActiveGroup
                    ? 'bg-primary/10 text-primary shadow-sm ring-1 ring-primary/15'
                    : 'text-muted-foreground hover:bg-accent/80 hover:text-foreground',
                )}
              >
                <Icon
                  className={cn(
                    'h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-105',
                    isActiveGroup && 'text-primary',
                  )}
                />
                {(!sidebarCollapsed || isMobile) && (
                  <span className="truncate">{group.label}</span>
                )}
              </Link>
            )}

            {visibleChildren &&
              visibleChildren.length > 0 &&
              (!sidebarCollapsed || isMobile) && (
                <div
                  className={cn(
                    'grid transition-[grid-template-rows,opacity] duration-200 ease-out',
                    isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
                  )}
                >
                  <div className="overflow-hidden">
                    <div className="mt-1 ml-4 space-y-0.5 border-l border-border/70 pl-3.5 py-0.5">
                      {visibleChildren.map((child) => {
                        const activeChild = location.pathname === child.path;
                        return (
                          <Link
                            key={child.path}
                            to={child.path}
                            onClick={() => isMobile && setMobileSidebarOpen(false)}
                            className={cn(
                              'flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs transition-all duration-150',
                              activeChild
                                ? 'bg-primary/10 font-medium text-primary'
                                : 'text-muted-foreground hover:translate-x-0.5 hover:bg-accent/70 hover:text-foreground',
                            )}
                          >
                            <span
                              className={cn(
                                'h-1.5 w-1.5 rounded-full transition-all duration-150 shrink-0',
                                activeChild ? 'bg-primary scale-100' : 'bg-transparent scale-0',
                              )}
                            />
                            <span className="truncate">{child.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
          </div>
        );
      })}
    </nav>
  );

  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;
  const userInitials = `${user?.firstName?.[0] || 'R'}${user?.lastName?.[0] || ''}`.toUpperCase();

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden md:flex md:flex-col sticky top-0 h-screen border-r border-border/80 bg-card/95 transition-[width] duration-200 ease-out shrink-0',
          sidebarCollapsed ? 'w-16' : 'w-64',
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-border/80 px-3">
          <Link to="/" className="group flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground shadow-sm transition-transform duration-150 group-hover:scale-105">
              RM
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold tracking-tight">
                  Radhix Hub
                </p>
                <p className="truncate text-[10px] text-muted-foreground">
                  The Next Technology Frontier
                </p>
              </div>
            )}
          </Link>
        </div>
        {renderNavLinks(false)}
        <div className="border-t border-border/80 p-2.5">
          {!sidebarCollapsed && (
            <div className="rounded-lg border border-border/60 bg-muted/50 px-2.5 py-2 transition-colors hover:bg-muted/80">
              <p className="text-[11px] font-medium text-foreground">
                Radhix Technologies
              </p>
              <p className="text-[10px] text-muted-foreground">
                Internal Marketing Platform
              </p>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px] animate-fade-in"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative z-10 flex w-[280px] max-w-[85vw] flex-col border-r border-border/80 bg-card shadow-2xl animate-slide-in-left">
            <div className="flex h-14 items-center justify-between border-b border-border/80 px-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground shadow-sm">
                  RM
                </div>
                <div>
                  <p className="text-xs font-semibold">Radhix Marketing Hub</p>
                  <p className="text-[10px] text-muted-foreground">
                    The Next Technology Frontier
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setMobileSidebarOpen(false)}
                aria-label="Close navigation"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            {renderNavLinks(true)}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-border/80 bg-card/85 px-3 sm:px-5 backdrop-blur-md supports-[backdrop-filter]:bg-card/75">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden shrink-0"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="hidden md:inline-flex shrink-0"
              onClick={toggleSidebarCollapsed}
              aria-label="Toggle sidebar"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </Button>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground truncate">
              <span className="hidden sm:inline font-medium text-foreground/80">
                Radhix Hub
              </span>
              <span className="hidden sm:inline">/</span>
              <span className="font-medium text-foreground truncate">
                {activeBreadcrumb.group}
              </span>
              {activeBreadcrumb.page && (
                <>
                  <span className="hidden md:inline">/</span>
                  <span className="hidden md:inline truncate">
                    {activeBreadcrumb.page}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="group"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 transition-transform duration-200 group-hover:rotate-45" />
              ) : (
                <Moon className="h-4 w-4 transition-transform duration-200 group-hover:-rotate-12" />
              )}
            </Button>

            {/* Notifications Popover */}
            <div ref={notifRef} className="relative">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label="Notifications"
                className="relative"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground shadow-sm">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </Button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-[calc(100vw-1.5rem)] max-w-80 origin-top-right rounded-xl border border-border/80 bg-card p-3 shadow-xl z-50 animate-scale-in">
                  <div className="flex items-center justify-between pb-2 border-b border-border/70">
                    <span className="text-xs font-semibold">Notifications</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => markAllReadMutation.mutate()}
                    >
                      Mark all read
                    </Button>
                  </div>
                  <div className="mt-2 max-h-72 space-y-2 overflow-y-auto">
                    {notificationsQuery.data?.items.length ? (
                      notificationsQuery.data.items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            if (!item.isRead) markReadMutation.mutate(item.id);
                            if (item.linkUrl) navigate(item.linkUrl);
                            setNotifOpen(false);
                          }}
                          className={cn(
                            'w-full rounded-lg border p-2.5 text-left text-xs transition-all duration-150 hover:border-primary/30 hover:bg-accent/70',
                            !item.isRead && 'border-primary/40 bg-primary/5',
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium">{item.title}</span>
                            {!item.isRead && (
                              <span className="h-2 w-2 rounded-full bg-primary shrink-0 animate-pulse" />
                            )}
                          </div>
                          <p className="mt-0.5 text-muted-foreground line-clamp-2">
                            {item.message}
                          </p>
                          <p className="mt-1 text-[10px] text-muted-foreground">
                            {formatDateTime(item.createdAt)}
                          </p>
                        </button>
                      ))
                    ) : (
                      <p className="py-6 text-center text-xs text-muted-foreground">
                        No notifications yet.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            <Link
              to="/profile"
              className="flex items-center gap-2 rounded-lg border border-border/80 bg-background/60 px-2 py-1 text-xs transition-all duration-150 hover:border-primary/35 hover:bg-accent/60"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary/12 text-[11px] font-semibold text-primary">
                {userInitials}
              </span>
              <div className="hidden sm:block text-left leading-tight">
                <p className="font-medium max-w-[130px] truncate">
                  {user?.firstName} {user?.lastName}
                </p>
                <p className="text-[10px] text-muted-foreground max-w-[130px] truncate">
                  {user?.role.name}
                </p>
              </div>
              {user?.twoFactorEnabled && (
                <Badge variant="success" className="hidden lg:inline-flex text-[10px] px-1.5 py-0">
                  <Shield className="mr-1 h-2.5 w-2.5" />
                  2FA
                </Badge>
              )}
            </Link>

            <Button
              variant="ghost"
              size="icon"
              onClick={handleLogout}
              aria-label="Sign out"
              title="Sign out"
              className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </header>

        <main className="flex-1 min-w-0 px-3 py-4 sm:px-5 sm:py-5 lg:px-7 lg:py-6">
          <div key={location.pathname} className="mx-auto w-full max-w-[1600px] animate-fade-up">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
