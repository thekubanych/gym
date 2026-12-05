import { type MeUser } from '@club/shared';
import {
  BarChart3,
  Bell,
  CalendarCheck2,
  CircleUserRound,
  ClipboardList,
  History,
  LayoutDashboard,
  LayoutGrid,
  ListChecks,
  type LucideIcon,
  Menu,
  Network,
  SlidersHorizontal,
  Sparkles,
  UserCog,
  Users,
} from 'lucide-react';

export type NavKey =
  | 'today'
  | 'plan'
  | 'team'
  | 'history'
  | 'overview'
  | 'manage'
  | 'dashboard'
  | 'monitoring'
  | 'notices'
  | 'cleanliness'
  | 'adminToday'
  | 'users'
  | 'structure'
  | 'settings'
  | 'profile'
  | 'more';

export interface NavItem {
  key: NavKey;
  href: string;
  icon: LucideIcon;
}

const ITEMS: Record<Exclude<NavKey, 'profile' | 'more'>, NavItem> = {
  today: { key: 'today', href: '/today', icon: CalendarCheck2 },
  plan: { key: 'plan', href: '/plan', icon: ClipboardList },
  team: { key: 'team', href: '/team', icon: Users },
  history: { key: 'history', href: '/history', icon: History },
  overview: { key: 'overview', href: '/overview', icon: LayoutGrid },
  manage: { key: 'manage', href: '/manage', icon: UserCog },
  dashboard: { key: 'dashboard', href: '/dashboard', icon: BarChart3 },
  monitoring: { key: 'monitoring', href: '/monitoring', icon: ListChecks },
  notices: { key: 'notices', href: '/notices', icon: Bell },
  cleanliness: { key: 'cleanliness', href: '/cleanliness', icon: Sparkles },
  adminToday: { key: 'adminToday', href: '/admin', icon: LayoutDashboard },
  users: { key: 'users', href: '/admin/users', icon: UserCog },
  structure: { key: 'structure', href: '/admin/structure', icon: Network },
  settings: { key: 'settings', href: '/admin/settings', icon: SlidersHorizontal },
};

type Key = keyof typeof ITEMS;

/** Sections of a role in the order of the side menu, and the ones that fit the phone tabs. */
function sectionsOf(user: MeUser): { side: Key[]; phone: Key[] } {
  const diary: Key[] = user.tracksDaily ? ['today'] : [];
  const history: Key[] = user.tracksDaily ? ['history'] : [];
  switch (user.role) {
    case 'ADMIN':
      return {
        side: [
          'adminToday',
          'dashboard',
          'monitoring',
          'plan',
          'users',
          'structure',
          'settings',
          'cleanliness',
          'notices',
        ],
        phone: ['adminToday', 'users', 'notices', 'cleanliness'],
      };
    case 'COACH':
    case 'HEAD_COACH':
      return {
        side: [
          ...diary,
          'overview',
          'dashboard',
          'monitoring',
          'manage',
          'cleanliness',
          'plan',
          ...history,
          'notices',
        ],
        phone: [...diary, 'overview', 'notices', 'cleanliness', 'plan'].slice(0, 4) as Key[],
      };
    case 'CAPTAIN':
      return {
        side: [
          ...diary,
          'team',
          'dashboard',
          'monitoring',
          'plan',
          'cleanliness',
          ...history,
          'notices',
        ],
        phone: [...diary, 'team', 'plan', 'notices', 'cleanliness'].slice(0, 4) as Key[],
      };
    case 'INSPECTOR':
      return {
        side: ['cleanliness', ...diary, ...history, 'notices'],
        phone: ['cleanliness', ...diary, 'notices', ...history].slice(0, 4) as Key[],
      };
    default:
      return {
        side: [...diary, 'dashboard', 'plan', ...history, 'notices'],
        phone: [...diary, 'plan', ...history, 'notices'].slice(0, 4) as Key[],
      };
  }
}

/** Navigation of the side menu on desktops. */
export function navFor(user: MeUser): NavItem[] {
  return sectionsOf(user).side.map((k) => ITEMS[k]);
}

/**
 * Phone tabs: up to four sections and the profile. Sections that do not fit
 * are listed on the profile tab, which is then called "More".
 */
export function phoneNavFor(user: MeUser): { tabs: NavItem[]; overflow: NavItem[] } {
  const { side, phone } = sectionsOf(user);
  const overflow = side.filter((k) => !phone.includes(k)).map((k) => ITEMS[k]);
  const last: NavItem =
    overflow.length > 0
      ? { key: 'more', href: '/profile', icon: Menu }
      : { key: 'profile', href: '/profile', icon: CircleUserRound };
  return { tabs: [...phone.map((k) => ITEMS[k]), last], overflow };
}

export function homeFor(user: MeUser): string {
  return navFor(user)[0]?.href ?? '/notices';
}
