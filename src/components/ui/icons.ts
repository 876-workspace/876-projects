import * as React from 'react'
import {
  ArchiveBoxIcon,
  ArrowDownTrayIcon,
  ArrowLeftIcon,
  ArrowPathIcon,
  ArrowRightIcon,
  ArrowRightOnRectangleIcon,
  ArrowTopRightOnSquareIcon,
  ArrowTrendingDownIcon,
  ArrowTrendingUpIcon,
  ArrowUpTrayIcon,
  ArrowsPointingInIcon,
  AtSymbolIcon,
  Bars2Icon,
  Bars3BottomLeftIcon,
  Bars3BottomRightIcon,
  Bars3Icon,
  BellAlertIcon,
  BoltIcon,
  BriefcaseIcon,
  BugAntIcon,
  BuildingLibraryIcon,
  BuildingOffice2Icon,
  CalculatorIcon,
  CalendarDaysIcon,
  ChartBarIcon,
  ChartPieIcon,
  ChatBubbleLeftIcon,
  CheckCircleIcon,
  CheckIcon,
  ChevronDoubleLeftIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpDownIcon,
  ChevronUpIcon,
  ClipboardDocumentIcon,
  ClipboardDocumentListIcon,
  CodeBracketIcon,
  CloudIcon,
  CommandLineIcon,
  ComputerDesktopIcon,
  Cog6ToothIcon,
  CreditCardIcon,
  CircleStackIcon,
  DocumentDuplicateIcon,
  DocumentTextIcon,
  EllipsisHorizontalIcon,
  EnvelopeIcon,
  EnvelopeOpenIcon,
  ExclamationCircleIcon,
  ExclamationTriangleIcon,
  EyeIcon,
  EyeSlashIcon,
  FingerPrintIcon,
  FlagIcon,
  FolderIcon,
  FolderPlusIcon,
  GlobeAltIcon,
  HashtagIcon,
  HomeIcon,
  IdentificationIcon,
  InboxIcon,
  InformationCircleIcon,
  KeyIcon,
  LifebuoyIcon,
  LinkIcon,
  LinkSlashIcon,
  ListBulletIcon,
  LockClosedIcon,
  MagnifyingGlassIcon,
  MapIcon,
  MinusIcon,
  MoonIcon,
  NumberedListIcon,
  PencilSquareIcon,
  PhoneIcon,
  PlusIcon,
  PrinterIcon,
  QueueListIcon,
  RectangleGroupIcon,
  RectangleStackIcon,
  ReceiptPercentIcon,
  ClockIcon,
  ShieldCheckIcon,
  ShareIcon,
  SignalIcon,
  SparklesIcon,
  Squares2X2Icon,
  SquaresPlusIcon,
  StrikethroughIcon,
  SunIcon,
  TagIcon,
  TableCellsIcon,
  TrashIcon,
  TruckIcon,
  UnderlineIcon,
  UserCircleIcon,
  UserGroupIcon,
  UserIcon,
  UserPlusIcon,
  UsersIcon,
  ViewColumnsIcon,
  AdjustmentsHorizontalIcon,
  PaintBrushIcon,
  WrenchScrewdriverIcon,
  WindowIcon,
  XCircleIcon,
  XMarkIcon,
  PhotoIcon,
  PlayCircleIcon,
  FunnelIcon,
  CpuChipIcon,
  DevicePhoneMobileIcon,
  DeviceTabletIcon,
  QuestionMarkCircleIcon,
  ServerIcon,
  ArrowDownCircleIcon,
  ArrowLeftStartOnRectangleIcon,
  ArrowRightEndOnRectangleIcon,
  ArrowsRightLeftIcon,
  ArrowUpCircleIcon,
  ArrowUturnLeftIcon,
  BanknotesIcon,
  CubeIcon,
  MinusCircleIcon,
  NoSymbolIcon,
  PaperAirplaneIcon,
  ReceiptRefundIcon,
  Square3Stack3DIcon,
  UserMinusIcon,
} from '@heroicons/react/24/outline'
import { StarIcon as StarOutlineIcon } from '@heroicons/react/24/outline'
import { StarIcon } from '@heroicons/react/24/solid'

export type IconComponent = React.ForwardRefExoticComponent<
  React.PropsWithoutRef<React.SVGProps<SVGSVGElement>> & {
    title?: string
    titleId?: string
  } & React.RefAttributes<SVGSVGElement>
>

export {
  BoltIcon,
  PencilSquareIcon,
  ArrowDownCircleIcon,
  ArrowLeftStartOnRectangleIcon,
  ArrowRightEndOnRectangleIcon,
  ArrowsRightLeftIcon,
  ArrowUpCircleIcon,
  ArrowUturnLeftIcon,
  BanknotesIcon,
  CubeIcon,
  MinusCircleIcon,
  NoSymbolIcon,
  PaperAirplaneIcon,
  ReceiptRefundIcon,
  Square3Stack3DIcon,
  UserMinusIcon,
  ArchiveBoxIcon,
  ArrowLeftIcon,
  ArrowPathIcon,
  ArrowRightIcon,
  ArrowRightOnRectangleIcon,
  ArrowTopRightOnSquareIcon,
  ArrowTrendingDownIcon,
  ArrowTrendingUpIcon,
  ArrowsPointingInIcon,
  AtSymbolIcon,
  BellAlertIcon,
  BriefcaseIcon,
  BugAntIcon,
  BuildingLibraryIcon,
  BuildingOffice2Icon,
  CalculatorIcon,
  CalendarDaysIcon,
  ChartBarIcon,
  ChartPieIcon,
  ChatBubbleLeftIcon,
  CheckCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  ClipboardDocumentIcon,
  ClipboardDocumentListIcon,
  ClockIcon,
  CodeBracketIcon,
  Cog6ToothIcon,
  CommandLineIcon,
  CreditCardIcon,
  CircleStackIcon,
  DocumentDuplicateIcon,
  DocumentTextIcon,
  EllipsisHorizontalIcon,
  EnvelopeIcon,
  ExclamationCircleIcon,
  ExclamationTriangleIcon,
  EyeIcon,
  EyeSlashIcon,
  FingerPrintIcon,
  FlagIcon,
  FolderIcon,
  FolderPlusIcon,
  GlobeAltIcon,
  HashtagIcon,
  HomeIcon,
  IdentificationIcon,
  InboxIcon,
  InformationCircleIcon,
  KeyIcon,
  LifebuoyIcon,
  LinkIcon,
  LinkSlashIcon,
  ListBulletIcon,
  LockClosedIcon,
  MagnifyingGlassIcon,
  MapIcon,
  MinusIcon,
  MoonIcon,
  NumberedListIcon,
  PlusIcon,
  PrinterIcon,
  QueueListIcon,
  RectangleStackIcon,
  ReceiptPercentIcon,
  ShieldCheckIcon,
  ShareIcon,
  SignalIcon,
  SparklesIcon,
  Squares2X2Icon,
  SquaresPlusIcon,
  StrikethroughIcon,
  SunIcon,
  TagIcon,
  TableCellsIcon,
  TrashIcon,
  TruckIcon,
  UnderlineIcon,
  AdjustmentsHorizontalIcon,
  PaintBrushIcon,
  WrenchScrewdriverIcon,
  UserCircleIcon,
  UserGroupIcon,
  UserIcon,
  UserPlusIcon,
  UsersIcon,
  ViewColumnsIcon,
  ChevronDoubleLeftIcon,
  WindowIcon,
  XCircleIcon,
  XMarkIcon,
  PhotoIcon,
  PlayCircleIcon,
  Bars3BottomLeftIcon,
}

export const PaintBrush = PaintBrushIcon

export const Activity = BoltIcon
export const Bot = CpuChipIcon
export const CircleHelp = QuestionMarkCircleIcon
export const Code = CodeBracketIcon
export const Link = LinkIcon
export const MessageSquare = ChatBubbleLeftIcon
export const Server = ServerIcon
export const Smartphone = DevicePhoneMobileIcon
export const Tablet = DeviceTabletIcon
export const AppWindow = WindowIcon
export const ArrowDownFromLine = ArrowDownTrayIcon
export const ArrowLeft = ArrowLeftIcon
export const ArrowRight = ArrowRightIcon
export const ArrowUpFromLine = ArrowUpTrayIcon
export const AtSign = AtSymbolIcon
export const BarChart3 = ChartBarIcon
export const Building2 = BuildingOffice2Icon
export const Bell = BellAlertIcon
export const Calendar = CalendarDaysIcon
export const CheckCircle = CheckCircleIcon
export const CheckCircle2 = CheckCircleIcon
export const ChevronDown = ChevronDownIcon
export const ChevronLeft = ChevronLeftIcon
export const ChevronRight = ChevronRightIcon
export const ChevronUp = ChevronUpIcon
export const ChevronsUpDown = ChevronUpDownIcon
export const CircleCheckIcon = CheckCircleIcon
export const ClipboardList = ClipboardDocumentListIcon
export const Copy = ClipboardDocumentIcon
export const Duplicate = DocumentDuplicateIcon
export const Merge = ArrowsPointingInIcon
export const Printer = PrinterIcon
export const CreditCard = CreditCardIcon
export const Database = CircleStackIcon
export const ExternalLink = ArrowTopRightOnSquareIcon
export const Eye = EyeIcon
export const EyeOff = EyeSlashIcon
export const Fingerprint = FingerPrintIcon
export const Flag = FlagIcon
export const Folder = FolderIcon
export const FolderPlus = FolderPlusIcon
export const GripVertical = Bars2Icon
export const Footprints = MapIcon
export const GitCommitVertical = CodeBracketIcon
export const Globe = GlobeAltIcon
export const Globe2 = GlobeAltIcon
export const Hash = HashtagIcon
export const Home = HomeIcon
export const Info = InformationCircleIcon
export const InfoIcon = InformationCircleIcon
export const KeyRound = KeyIcon
export const LayoutDashboard = Squares2X2Icon
export const LayoutGrid = Squares2X2Icon
export const LayoutList = QueueListIcon
export const TableIcon = TableCellsIcon
export const Phone = PhoneIcon
export const Link2 = LinkIcon
export const LinkSlash = LinkSlashIcon
export const ListBullet = ListBulletIcon
export const ListOrdered = NumberedListIcon
export const Loader2Icon = ArrowPathIcon
export const Lock = LockClosedIcon
export const LogOut = ArrowRightOnRectangleIcon
export const Mail = EnvelopeIcon
export const MailCheck = EnvelopeOpenIcon
export const MapPin = MapIcon
export const Minus = MinusIcon
export const Monitor = ComputerDesktopIcon
export const Moon = MoonIcon
export const MoreHorizontalIcon = EllipsisHorizontalIcon
export const OctagonXIcon = XCircleIcon
export const MenuIcon = Bars3BottomLeftIcon
export const AlignLeft = Bars3BottomLeftIcon
export const AlignCenter = Bars3Icon
export const AlignRight = Bars3BottomRightIcon
/** Returns one level up a drill-down stack; a single arrow means "previous". */
export const ChevronsLeft = ChevronDoubleLeftIcon
export const Pencil = PencilSquareIcon
export const Plus = PlusIcon
export const RefreshCw = ArrowPathIcon
export const RectangleGroup = RectangleGroupIcon
export const SearchIcon = MagnifyingGlassIcon
export const Settings = Cog6ToothIcon
export const Shield = ShieldCheckIcon
export const ShieldCheck = ShieldCheckIcon
export const Share2 = ShareIcon
export const Sparkles = SparklesIcon
export const StickyNote = ClipboardDocumentIcon
export const Strikethrough = StrikethroughIcon
export const Underline = UnderlineIcon
export const Star = StarIcon
export const StarOutline = StarOutlineIcon
export const Sun = SunIcon
export const SunMoon = SunIcon
export const Terminal = CommandLineIcon
export const Cloud = CloudIcon
export const Trash = TrashIcon
export const TrendingDown = ArrowTrendingDownIcon
export const TrendingUp = ArrowTrendingUpIcon
export const TriangleAlertIcon = ExclamationTriangleIcon
export const User = UserIcon
export const UserPlus = UserPlusIcon
export const UserRoundCheck = UserCircleIcon
export const Users = UsersIcon
export const Waves = SignalIcon
export const X = XMarkIcon
export const XCircle = XCircleIcon
export const XIcon = XMarkIcon
export const AlertCircle = ExclamationCircleIcon
export const ReceiptText = DocumentTextIcon
export const ReceiptPercent = ReceiptPercentIcon
export const Clock = ClockIcon
export const ArchiveBox = ArchiveBoxIcon
export const Briefcase = BriefcaseIcon
export const BugAnt = BugAntIcon
export const BuildingLibrary = BuildingLibraryIcon
export const Identification = IdentificationIcon
export const Lifebuoy = LifebuoyIcon
export const UserGroup = UserGroupIcon
export const ViewColumns = ViewColumnsIcon

// Sidebar panel icon — matches the Lucide `SidebarIcon` used in fumadocs
export const SidebarPanelIcon = (
  props: React.SVGProps<SVGSVGElement>
): React.ReactElement =>
  React.createElement(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 2,
      strokeLinecap: 'round' as const,
      strokeLinejoin: 'round' as const,
      'aria-hidden': true,
      ...props,
    },
    React.createElement('rect', {
      width: '18',
      height: '18',
      x: '3',
      y: '3',
      rx: '2',
    }),
    React.createElement('path', { d: 'M9 3v18' })
  )

/**
 * The sidebar toggle. A rounded panel, not three stacked lines: this control
 * shows and hides a docked rail, while a hamburger is the icon for a menu that
 * opens over the page — which is what `MenuIcon` stays for.
 */
export const PanelLeftIcon = SidebarPanelIcon

/**
 * Push-pin for report pins. Heroicons 24/outline ships no pin, so the center
 * and viewer share this stroke-style glyph: `fill="none"` reads unpinned,
 * `fill="currentColor"` reads pinned.
 */
export const PinIcon = (
  props: React.SVGProps<SVGSVGElement>
): React.ReactElement =>
  React.createElement(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.5,
      strokeLinecap: 'round' as const,
      strokeLinejoin: 'round' as const,
      'aria-hidden': true,
      ...props,
    },
    React.createElement('path', {
      d: 'M9 4h6v5l3 4v2H6v-2l3-4V4z',
    }),
    React.createElement('path', { d: 'M12 15v6' })
  )

export const Pin = PinIcon
export const Funnel = FunnelIcon
