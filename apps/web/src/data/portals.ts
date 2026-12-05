import {
  HeartPulse,
  Ambulance,
  Hospital,
  Radio,
  LayoutDashboard,
  ClipboardList,
  FileHeart,
  BedDouble,
  Route,
  MapPinned,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import type { Role } from '@resq/shared';
export interface PortalConfig {
  slug: string;
  label: string;
  short: string;
  title: string;
  description: string;
  icon: LucideIcon;
  accent: string;
  modules: {
    path: string;
    label: string;
    icon: LucideIcon;
    title: string;
    description: string;
  }[];
}
export const portals: Record<Role, PortalConfig> = {
  CITIZEN: {
    slug: 'citizen',
    label: 'Citizen & patient',
    short: 'Personal workspace',
    title: 'Your care, connected.',
    description:
      'One place for emergency assistance, your health records, and the people looking after you.',
    icon: HeartPulse,
    accent: 'teal',
    modules: [
      {
        path: 'requests',
        label: 'My requests',
        icon: ClipboardList,
        title: 'Your emergency requests',
        description:
          'Your requests and their response updates will appear here when emergency coordination becomes available.',
      },
      {
        path: 'records',
        label: 'Health records',
        icon: FileHeart,
        title: 'Your health, in one place',
        description:
          'Secure report storage and your care history are coming soon. No records have been uploaded.',
      },
    ],
  },
  AMBULANCE: {
    slug: 'ambulance',
    label: 'Ambulance crew',
    short: 'Response workspace',
    title: 'Ready for the next response.',
    description:
      'Your response workspace for assignments, patient handovers, and the journey to care.',
    icon: Ambulance,
    accent: 'blue',
    modules: [
      {
        path: 'assignments',
        label: 'Assignments',
        icon: ClipboardList,
        title: 'Your response assignments',
        description:
          'Assigned emergencies and acceptance controls will appear here when dispatch becomes available.',
      },
      {
        path: 'journeys',
        label: 'Journeys',
        icon: Route,
        title: 'A clear path to care',
        description:
          'Trip tracking and patient handover details are coming soon. There are no journeys to display.',
      },
    ],
  },
  HOSPITAL: {
    slug: 'hospital',
    label: 'Hospital team',
    short: 'Hospital workspace',
    title: 'Make room for better care.',
    description:
      'Coordinate incoming patients, care resources, and hospital handovers from one workspace.',
    icon: Hospital,
    accent: 'violet',
    modules: [
      {
        path: 'arrivals',
        label: 'Incoming patients',
        icon: ClipboardList,
        title: 'Incoming patient requests',
        description:
          'Patient arrival requests and admission confirmations will appear here when hospital coordination becomes available.',
      },
      {
        path: 'resources',
        label: 'Care resources',
        icon: BedDouble,
        title: 'Resources your team can count on',
        description:
          'Bed capacity, equipment and resource updates are coming soon. No availability is being reported yet.',
      },
    ],
  },
  COMMAND: {
    slug: 'command',
    label: 'Command center',
    short: 'Coordination workspace',
    title: 'See the whole response.',
    description:
      'A shared view of emergency requests, response teams, and the hospitals that connect them.',
    icon: Radio,
    accent: 'teal',
    modules: [
      {
        path: 'incidents',
        label: 'Incidents',
        icon: ClipboardList,
        title: 'Emergency coordination',
        description:
          'Incoming incidents and dispatch controls will appear here when emergency coordination becomes available.',
      },
      {
        path: 'coverage',
        label: 'Response coverage',
        icon: MapPinned,
        title: 'Understand your response network',
        description:
          'Ambulance coverage and hospital capacity views are coming soon. No live locations are being displayed.',
      },
    ],
  },
};
export const commonNavigation = [
  { path: '', label: 'Overview', icon: LayoutDashboard },
  { path: 'account', label: 'My account', icon: UserRound },
];
export function portalPath(role: Role) {
  return `/${portals[role].slug}`;
}
