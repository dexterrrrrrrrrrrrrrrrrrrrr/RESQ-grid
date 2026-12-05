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
  Video,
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
      'Request emergency assistance and follow the people helping you, from dispatch to hospital admission.',
    icon: HeartPulse,
    accent: 'teal',
    modules: [
      {
        path: 'map',
        label: 'Map & location',
        icon: MapPinned,
        title: 'Live maps',
        description: 'Device GPS, address search and OpenStreetMap.',
      },
      {
        path: 'requests',
        label: 'My requests',
        icon: ClipboardList,
        title: 'Your emergency requests',
        description:
          'Your emergency requests, assigned teams and response timelines.',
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
        path: 'map',
        label: 'Map & location',
        icon: MapPinned,
        title: 'Live maps',
        description: 'Device GPS, address search and OpenStreetMap.',
      },
      {
        path: 'assignments',
        label: 'Assignments',
        icon: ClipboardList,
        title: 'Your response assignments',
        description:
          'Accept assigned emergencies and keep everyone informed as you respond.',
      },
      {
        path: 'consultations',
        label: 'Video consultation',
        icon: Video,
        title: 'Crew–hospital video',
        description: 'Meet the receiving hospital on your assigned response.',
      },
      {
        path: 'journeys',
        label: 'Journeys',
        icon: Route,
        title: 'A clear path to care',
        description:
          'Follow your response steps from acceptance to hospital handover.',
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
        path: 'map',
        label: 'Map & location',
        icon: MapPinned,
        title: 'Live maps',
        description: 'Device GPS, address search and OpenStreetMap.',
      },
      {
        path: 'care',
        label: 'Patient care',
        icon: FileHeart,
        title: 'Hospital care',
        description: 'Doctor assignment, clinical handover and discharge.',
      },
      {
        path: 'consultations',
        label: 'Video consultation',
        icon: Video,
        title: 'Crew–hospital video',
        description: 'Meet the assigned ambulance crew before arrival.',
      },
      {
        path: 'arrivals',
        label: 'Incoming patients',
        icon: ClipboardList,
        title: 'Incoming patient requests',
        description:
          'Confirm incoming patients and complete admission when the crew arrives.',
      },
      {
        path: 'resources',
        label: 'Care resources',
        icon: BedDouble,
        title: 'Resources your team can count on',
        description:
          'View your hospital beds, including available, reserved and occupied capacity.',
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
        path: 'team',
        label: 'Team access',
        icon: UserRound,
        title: 'Team access',
        description: 'Invite hospital and ambulance teammates.',
      },
      {
        path: 'planning',
        label: 'Disaster planning',
        icon: MapPinned,
        title: 'Disaster planning',
        description:
          'Evaluate scenarios against the connected response network.',
      },
      {
        path: 'map',
        label: 'Map & location',
        icon: MapPinned,
        title: 'Live maps',
        description: 'Device GPS, address search and OpenStreetMap.',
      },
      {
        path: 'incidents',
        label: 'Incidents',
        icon: ClipboardList,
        title: 'Emergency coordination',
        description:
          'Review incoming incidents and assign an available crew and receiving hospital.',
      },
      {
        path: 'coverage',
        label: 'Coverage & readiness',
        icon: MapPinned,
        title: 'Understand your response network',
        description:
          'View connected ambulance crews and hospital bed availability.',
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
