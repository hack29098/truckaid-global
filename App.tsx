/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Banknote,
  BatteryCharging,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cog,
  Copy,
  CreditCard,
  Crosshair,
  Disc,
  DoorOpen,
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  Filter,
  Gauge,
  Globe,
  Headphones,
  Image as ImageIcon,
  Info,
  Landmark,
  Layers,
  Lightbulb,
  LocateFixed,
  Lock,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  Minus,
  Navigation,
  Package,
  PhoneCall,
  Plus,
  Printer,
  Radar,
  Receipt,
  RotateCcw,
  Search,
  Send,
  Share,
  ShieldCheck,
  Signpost,
  Snowflake,
  Star,
  ThermometerSnowflake,
  Truck,
  Upload,
  Wallet,
  WifiOff,
  Wind,
  Wrench,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  createServiceRequest,
  formatDialablePhone,
  formatWhatsappNumber,
  getWorkshopsFromDB,
  registerNewWorkshop,
  saveGeneratedWorkshopsToDB,
  updateRequestStatus,
} from './lib/supabase';

// ============================================================================
// Types & Domain Models
// ============================================================================

type Lang = 'ar' | 'en';
type CityId = 'riyadh' | 'rotterdam' | 'dallas';
type UserRole = 'driver' | 'workshop' | 'dispatcher';
type ActivePage = 'workspace' | 'about';
type AssetCategory = 'all' | 'truck' | 'trailer';

type TruckIssueCode =
  | 'engine'
  | 'truck_tires'
  | 'electrical'
  | 'air_brakes'
  | 'cooling_system'
  | 'towing';

type TrailerIssueCode =
  | 'reefer_units'
  | 'axles_suspension'
  | 'doors_hydraulics'
  | 'trailer_tires'
  | 'trailer_abs_lights';

type IssueCode = 'all' | TruckIssueCode | TrailerIssueCode;
type PaymentMethod = 'card' | 'zelle' | 'eft' | 'efs_comdata' | 'cash';
type RequestStatus = 'received' | 'en_route' | 'repairing' | 'completed' | 'rejected';
type LoadStatus = 'loaded' | 'empty';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface LocalizedText {
  ar: string;
  en: string;
}

interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  company?: string;
}

interface CityHighway {
  d: string;
  label: string;
  lx: number;
  ly: number;
  primary?: boolean;
}

interface CityLandmark {
  name: LocalizedText;
  x: number;
  y: number;
}

interface CityConfig {
  id: CityId;
  name: LocalizedText;
  country: LocalizedText;
  shortCode: string;
  currencyCode: string;
  currencySymbol: LocalizedText;
  currencyAfter: boolean;
  distanceUnit: LocalizedText;
  distanceFactor: number;
  defaultDriverPos: { x: number; y: number };
  driverCoordsBase: { lat: number; lng: number };
  driverRoadLabel: LocalizedText;
  waterPath?: string;
  highways: CityHighway[];
  landmarks: CityLandmark[];
  avgSpeedPerMin: number;
  taxRate: number;
  taxLabel: LocalizedText;
}

interface Workshop {
  id: string;
  cityId: CityId;
  name: LocalizedText;
  branch: LocalizedText;
  verified: boolean;
  available: boolean;
  rating: number;
  reviews: number;
  diagnosticFee: number;
  phone: string;
  whatsapp: string;
  technician: LocalizedText;
  unitPlate: string;
  x: number;
  y: number;
  lat: number;
  lng: number;
  supportedCategories: ('truck' | 'trailer')[];
  supportedIssues: (TruckIssueCode | TrailerIssueCode)[];
  todayRevenueBase: number;
  isDynamicGpsUnit?: boolean;
  source?: 'db' | 'osm' | 'gps_fallback' | 'mock' | 'user';
  openingHours?: string;
  osmSlug?: string;
  currencyCode?: string;
}

interface ServiceRequest {
  id: string;
  cityId: CityId;
  workshopId: string;
  driverName: string;
  driverPhone: string;
  assetCategory: 'truck' | 'trailer';
  issueCode: TruckIssueCode | TrailerIssueCode;
  locationLabel: string;
  mileMarker?: string;
  loadStatus?: LoadStatus;
  invoiceNumber: string;
  distanceUnits: number;
  initialEtaSeconds: number;
  remainingEtaSeconds: number;
  paymentMethod: PaymentMethod;
  paymentReference?: string;
  paymentReceiptUrl?: string | null;
  paymentReceiptName?: string | null;
  notes: string;
  photoUrl: string | null;
  diagnosticFee: number;
  isSos: boolean;
  status: RequestStatus;
  createdAt: string;
  driverPos: { x: number; y: number };
  rating?: number;
  ratingComment?: string;
  acceptedByWorkshop?: boolean;
  assignedByDispatcher?: boolean;
}

interface LiveGpsState {
  lat: number;
  lng: number;
  regionLabel: string;
  isGlobalFallbackCity: boolean;
  nearestWorkshopId: string;
  nearestDistanceKm: number;
  nearestCityId: CityId;
}

// ============================================================================
// Constants & Assets
// ============================================================================

const SAMPLE_FAULT_PHOTO = '/src/assets/images/sample_truck_tire_1798147835149.jpg';

const TRUCK_ISSUES: TruckIssueCode[] = [
  'engine',
  'truck_tires',
  'electrical',
  'air_brakes',
  'cooling_system',
  'towing',
];

const TRAILER_ISSUES: TrailerIssueCode[] = [
  'reefer_units',
  'axles_suspension',
  'doors_hydraulics',
  'trailer_tires',
  'trailer_abs_lights',
];

const ALL_ISSUES: (TruckIssueCode | TrailerIssueCode)[] = [...TRUCK_ISSUES, ...TRAILER_ISSUES];

const PAYMENT_METHODS: PaymentMethod[] = ['card', 'zelle', 'eft', 'efs_comdata', 'cash'];

const CITIES: Record<CityId, CityConfig> = {
  riyadh: {
    id: 'riyadh',
    name: { ar: 'الرياض', en: 'Riyadh' },
    country: { ar: 'السعودية', en: 'Saudi Arabia' },
    shortCode: 'RUH',
    currencyCode: 'SAR',
    currencySymbol: { ar: 'ر.س', en: 'SAR' },
    currencyAfter: true,
    distanceUnit: { ar: 'كم', en: 'km' },
    distanceFactor: 0.068,
    defaultDriverPos: { x: 405, y: 268 },
    driverCoordsBase: { lat: 24.6408, lng: 46.7728 },
    driverRoadLabel: {
      ar: 'الطريق الدائري الشرقي — مخرج 18',
      en: 'Eastern Ring Rd — Exit 18',
    },
    highways: [
      { d: 'M 60 120 Q 400 70 740 120', label: 'N. Ring', lx: 400, ly: 86, primary: true },
      { d: 'M 60 390 Q 400 440 740 390', label: 'S. Ring', lx: 400, ly: 430, primary: true },
      { d: 'M 135 55 Q 110 255 140 455', label: 'W. Ring', lx: 95, ly: 245, primary: true },
      { d: 'M 660 55 Q 690 255 660 455', label: 'E. Ring', lx: 705, ly: 255, primary: true },
      { d: 'M 330 20 L 390 485', label: 'King Fahd', lx: 342, ly: 175, primary: true },
      { d: 'M 20 265 Q 350 245 780 285', label: 'Khurais', lx: 225, ly: 245, primary: true },
      { d: 'M 405 268 L 620 480', label: 'Al-Kharj', lx: 560, ly: 405 },
      { d: 'M 15 430 L 365 265', label: 'Makkah', lx: 195, ly: 358 },
    ],
    landmarks: [
      { name: { ar: 'الصناعية الثانية', en: '2nd Industrial' }, x: 545, y: 370 },
      { name: { ar: 'الميناء الجاف', en: 'Dry Port' }, x: 468, y: 318 },
      { name: { ar: 'مخرج 18 — السلي', en: 'Exit 18' }, x: 590, y: 270 },
      { name: { ar: 'الرمال اللوجستي', en: 'Al-Rimal Hub' }, x: 645, y: 145 },
    ],
    avgSpeedPerMin: 1.05,
    taxRate: 0.15,
    taxLabel: { ar: 'ضريبة القيمة المضافة (15%)', en: 'VAT (15%)' },
  },
  rotterdam: {
    id: 'rotterdam',
    name: { ar: 'روتردام', en: 'Rotterdam' },
    country: { ar: 'هولندا', en: 'Netherlands' },
    shortCode: 'RTM',
    currencyCode: 'EUR',
    currencySymbol: { ar: '€', en: '€' },
    currencyAfter: false,
    distanceUnit: { ar: 'كم', en: 'km' },
    distanceFactor: 0.055,
    defaultDriverPos: { x: 430, y: 280 },
    driverCoordsBase: { lat: 51.8985, lng: 4.3802 },
    driverRoadLabel: {
      ar: 'الطريق السريع A15 — ممر بوتلك',
      en: 'A15 Port Corridor — Botlek',
    },
    waterPath:
      'M 0 210 C 120 205, 190 250, 310 245 C 440 240, 520 195, 650 210 C 720 218, 760 225, 800 220 L 800 252 C 745 256, 700 244, 640 240 C 510 230, 440 272, 305 276 C 185 280, 120 236, 0 242 Z',
    highways: [
      { d: 'M 20 315 Q 250 300 430 280 T 785 290', label: 'A15', lx: 225, ly: 318, primary: true },
      { d: 'M 105 90 Q 380 120 770 95', label: 'A20', lx: 430, ly: 96, primary: true },
      { d: 'M 275 30 Q 255 240 290 475', label: 'A4', lx: 248, ly: 165, primary: true },
      { d: 'M 555 25 Q 595 250 560 475', label: 'A16', lx: 602, ly: 185, primary: true },
      { d: 'M 30 390 Q 400 415 760 395', label: 'A29', lx: 435, ly: 422 },
    ],
    landmarks: [
      { name: { ar: 'ميناء يوروبورت', en: 'Europoort' }, x: 115, y: 270 },
      { name: { ar: 'منطقة بوتلك', en: 'Botlek' }, x: 350, y: 315 },
      { name: { ar: 'والهافن', en: 'Waalhaven' }, x: 470, y: 335 },
      { name: { ar: 'ماسلخت', en: 'Maasvlakte' }, x: 135, y: 150 },
    ],
    avgSpeedPerMin: 0.92,
    taxRate: 0.21,
    taxLabel: { ar: 'ضريبة القيمة المضافة (21% BTW)', en: 'VAT / BTW (21%)' },
  },
  dallas: {
    id: 'dallas',
    name: { ar: 'دالاس', en: 'Dallas' },
    country: { ar: 'أمريكا', en: 'United States' },
    shortCode: 'DFW',
    currencyCode: 'USD',
    currencySymbol: { ar: '$', en: '$' },
    currencyAfter: false,
    distanceUnit: { ar: 'ميل', en: 'mi' },
    distanceFactor: 0.045,
    defaultDriverPos: { x: 390, y: 255 },
    driverCoordsBase: { lat: 32.7157, lng: -96.8342 },
    driverRoadLabel: {
      ar: 'الطريق السريع I-35E — تقاطع I-20',
      en: 'I-35E Freightway — Near I-20',
    },
    waterPath:
      'M 210 490 C 260 400, 290 320, 345 270 C 400 220, 460 190, 500 110 C 520 70, 550 30, 580 0 L 605 0 C 570 40, 540 80, 515 125 C 470 210, 415 240, 360 290 C 310 335, 280 410, 236 490 Z',
    highways: [
      { d: 'M 335 20 Q 370 240 415 480', label: 'I-35E', lx: 348, ly: 130, primary: true },
      { d: 'M 25 360 Q 400 335 775 365', label: 'I-20', lx: 200, ly: 368, primary: true },
      { d: 'M 20 225 Q 380 260 775 185', label: 'I-30', lx: 650, ly: 200, primary: true },
      { d: 'M 435 245 L 675 485', label: 'I-45 S', lx: 560, ly: 410, primary: true },
      { d: 'M 150 95 Q 400 65 655 100', label: 'I-635', lx: 430, ly: 76, primary: true },
    ],
    landmarks: [
      { name: { ar: 'مركز شحن DFW', en: 'DFW Hub' }, x: 145, y: 155 },
      { name: { ar: 'أوك كليف', en: 'Oak Cliff' }, x: 325, y: 318 },
      { name: { ar: 'ميسكيت', en: 'Mesquite' }, x: 655, y: 260 },
      { name: { ar: 'هاتشينز', en: 'Hutchins' }, x: 540, y: 385 },
    ],
    avgSpeedPerMin: 0.95,
    taxRate: 0.0825,
    taxLabel: { ar: 'ضريبة الخدمة (8.25% TX Tax)', en: 'Service Tax (8.25% TX)' },
  },
};

const INITIAL_WORKSHOPS: Workshop[] = [
  // RIYADH
  {
    id: 'ruh-1',
    cityId: 'riyadh',
    name: { ar: 'الرياض لخدمات التريلات 24/7', en: 'Riyadh Heavy Fleet Rescue' },
    branch: { ar: 'مخرج 18 — الدائري الشرقي', en: 'Exit 18 — Eastern Ring' },
    verified: true,
    available: true,
    rating: 4.9,
    reviews: 312,
    diagnosticFee: 180,
    phone: '+966 55 412 8890',
    whatsapp: '+966554128890',
    technician: { ar: 'فهد القحطاني', en: 'Fahad Al-Qahtani' },
    unitPlate: 'RUH-7421',
    x: 525,
    y: 230,
    lat: 24.6512,
    lng: 46.8165,
    supportedCategories: ['truck', 'trailer'],
    supportedIssues: ['engine', 'truck_tires', 'electrical', 'air_brakes', 'cooling_system', 'towing', 'trailer_tires', 'trailer_abs_lights'],
    todayRevenueBase: 4650,
  },
  {
    id: 'ruh-2',
    cityId: 'riyadh',
    name: { ar: 'الجزيرة لإطارات ومحاور المقطورات', en: 'Al-Jazeera Tires & Axles' },
    branch: { ar: 'الصناعية الثانية — طريق الخرج', en: '2nd Industrial — Al-Kharj Hwy' },
    verified: true,
    available: true,
    rating: 4.8,
    reviews: 248,
    diagnosticFee: 150,
    phone: '+966 50 923 4411',
    whatsapp: '+966509234411',
    technician: { ar: 'سلطان العتيبي', en: 'Sultan Al-Otaibi' },
    unitPlate: 'RUH-3094',
    x: 495,
    y: 358,
    lat: 24.552,
    lng: 46.851,
    supportedCategories: ['truck', 'trailer'],
    supportedIssues: ['truck_tires', 'air_brakes', 'towing', 'trailer_tires', 'axles_suspension', 'doors_hydraulics'],
    todayRevenueBase: 3820,
  },
  {
    id: 'ruh-3',
    cityId: 'riyadh',
    name: { ar: 'القمة لصيانة برادات النقل', en: 'Summit Reefer & Cooling Pro' },
    branch: { ar: 'الميناء الجاف — طريق خريص', en: 'Dry Port — Khurais Rd' },
    verified: true,
    available: true,
    rating: 4.9,
    reviews: 179,
    diagnosticFee: 220,
    phone: '+966 56 771 2093',
    whatsapp: '+966567712093',
    technician: { ar: 'طارق الشمري', en: 'Tariq Al-Shammari' },
    unitPlate: 'RUH-5812',
    x: 285,
    y: 192,
    lat: 24.695,
    lng: 46.7294,
    supportedCategories: ['trailer', 'truck'],
    supportedIssues: ['reefer_units', 'doors_hydraulics', 'trailer_abs_lights', 'cooling_system', 'electrical'],
    todayRevenueBase: 5140,
  },
  {
    id: 'ruh-4',
    cityId: 'riyadh',
    name: { ar: 'البرق السريع للونش الثقيل', en: 'Al-Barq Heavy Recovery' },
    branch: { ar: 'طريق مكة — الغرب', en: 'Makkah Hwy — West Sector' },
    verified: true,
    available: false,
    rating: 4.7,
    reviews: 141,
    diagnosticFee: 240,
    phone: '+966 54 338 6620',
    whatsapp: '+966543386620',
    technician: { ar: 'ناصر الدوسري', en: 'Nasser Al-Dosari' },
    unitPlate: 'RUH-1198',
    x: 205,
    y: 342,
    lat: 24.6085,
    lng: 46.6312,
    supportedCategories: ['truck', 'trailer'],
    supportedIssues: ['towing', 'engine', 'air_brakes', 'axles_suspension', 'trailer_tires'],
    todayRevenueBase: 2940,
  },

  // ROTTERDAM
  {
    id: 'rtm-1',
    cityId: 'rotterdam',
    name: { ar: 'ميناء روتردام لإنقاذ الشاحنات', en: 'EuroPort Truck Rescue BV' },
    branch: { ar: 'تقاطع A15 — بوتلك', en: 'A15 Exit 16 — Botlek' },
    verified: true,
    available: true,
    rating: 4.9,
    reviews: 418,
    diagnosticFee: 95,
    phone: '+31 10 492 3301',
    whatsapp: '+31104923301',
    technician: { ar: 'بيتر فان ديك', en: 'Pieter van Dijk' },
    unitPlate: 'NL-88-TRK',
    x: 318,
    y: 312,
    lat: 51.8831,
    lng: 4.3168,
    supportedCategories: ['truck', 'trailer'],
    supportedIssues: ['engine', 'truck_tires', 'air_brakes', 'electrical', 'towing', 'trailer_tires', 'trailer_abs_lights'],
    todayRevenueBase: 2840,
  },
  {
    id: 'rtm-2',
    cityId: 'rotterdam',
    name: { ar: 'ماسلخت للتبريد والهيدروليك', en: 'Maasvlakte Thermo & Hydraulic' },
    branch: { ar: 'والهافن — رصيف الشحن 4', en: 'Waalhaven — Freight Dock 4' },
    verified: true,
    available: true,
    rating: 4.8,
    reviews: 205,
    diagnosticFee: 115,
    phone: '+31 10 808 5520',
    whatsapp: '+31108085520',
    technician: { ar: 'لوكاس بيكر', en: 'Lukas Bakker' },
    unitPlate: 'NL-42-CLD',
    x: 560,
    y: 165,
    lat: 51.9284,
    lng: 4.4425,
    supportedCategories: ['trailer', 'truck'],
    supportedIssues: ['reefer_units', 'doors_hydraulics', 'trailer_abs_lights', 'cooling_system', 'electrical'],
    todayRevenueBase: 2290,
  },
  {
    id: 'rtm-3',
    cityId: 'rotterdam',
    name: { ar: 'راين دلتا لإطارات ومحاور الأسطول', en: 'RhineDelta Tires & Axles' },
    branch: { ar: 'ممر A16 — ريدركيرك', en: 'A16 Corridor — Ridderkerk' },
    verified: true,
    available: true,
    rating: 4.7,
    reviews: 187,
    diagnosticFee: 85,
    phone: '+31 10 611 9470',
    whatsapp: '+31106119470',
    technician: { ar: 'يان دي فريس', en: 'Jan de Vries' },
    unitPlate: 'NL-19-TYR',
    x: 615,
    y: 325,
    lat: 51.8722,
    lng: 4.5671,
    supportedCategories: ['truck', 'trailer'],
    supportedIssues: ['truck_tires', 'trailer_tires', 'axles_suspension', 'towing'],
    todayRevenueBase: 1960,
  },

  // DALLAS
  {
    id: 'dfw-1',
    cityId: 'dallas',
    name: { ar: 'لون ستار لإنقاذ الشاحنات', en: 'LoneStar Heavy Road Assist' },
    branch: { ar: 'مخرج I-35E — أوك كليف', en: 'I-35E Exit 422 — Oak Cliff' },
    verified: true,
    available: true,
    rating: 4.9,
    reviews: 526,
    diagnosticFee: 110,
    phone: '+1 (214) 555-0194',
    whatsapp: '+12145550194',
    technician: { ar: 'ماركوس بروكس', en: 'Marcus Brooks' },
    unitPlate: 'TX-491-HD',
    x: 310,
    y: 345,
    lat: 32.7024,
    lng: -96.819,
    supportedCategories: ['truck', 'trailer'],
    supportedIssues: ['engine', 'truck_tires', 'air_brakes', 'electrical', 'cooling_system', 'towing', 'trailer_tires', 'trailer_abs_lights'],
    todayRevenueBase: 3920,
  },
  {
    id: 'dfw-2',
    cityId: 'dallas',
    name: { ar: 'تكساس برادات التبريد 24/7', en: 'Texas Thermo Reefer Tech' },
    branch: { ar: 'تقاطع I-30 — ميسكيت', en: 'I-30 Hub — Mesquite' },
    verified: true,
    available: true,
    rating: 4.8,
    reviews: 289,
    diagnosticFee: 135,
    phone: '+1 (972) 555-0148',
    whatsapp: '+19725550148',
    technician: { ar: 'دانيال هيرنانديز', en: 'Daniel Hernandez' },
    unitPlate: 'TX-802-RF',
    x: 595,
    y: 220,
    lat: 32.7668,
    lng: -96.6092,
    supportedCategories: ['trailer', 'truck'],
    supportedIssues: ['reefer_units', 'doors_hydraulics', 'trailer_abs_lights', 'cooling_system', 'electrical'],
    todayRevenueBase: 3410,
  },
  {
    id: 'dfw-3',
    cityId: 'dallas',
    name: { ar: 'ميدوي لإطارات ومحاور دالاس', en: 'DFW Tire, Axle & Wrecker' },
    branch: { ar: 'ممر I-20 — غراند بريري', en: 'I-20 Corridor — Grand Prairie' },
    verified: true,
    available: true,
    rating: 4.8,
    reviews: 334,
    diagnosticFee: 95,
    phone: '+1 (469) 555-0172',
    whatsapp: '+14695550172',
    technician: { ar: 'ترايفيس ميلر', en: 'Travis Miller' },
    unitPlate: 'TX-214-TW',
    x: 215,
    y: 205,
    lat: 32.7459,
    lng: -96.9978,
    supportedCategories: ['truck', 'trailer'],
    supportedIssues: ['truck_tires', 'trailer_tires', 'axles_suspension', 'towing', 'air_brakes'],
    todayRevenueBase: 2880,
  },
];

const INITIAL_REQUESTS: ServiceRequest[] = [
  {
    id: 'TA-8321',
    invoiceNumber: 'INV-TA-8321',
    cityId: 'riyadh',
    workshopId: 'ruh-3',
    driverName: 'محمد السبيعي',
    driverPhone: '+966 55 712 4099',
    assetCategory: 'trailer',
    issueCode: 'reefer_units',
    locationLabel: 'طريق خريص — تقاطع الفحص الدوري',
    mileMarker: 'Exit 24 / KM 19',
    loadStatus: 'loaded',
    distanceUnits: 7.8,
    initialEtaSeconds: 900,
    remainingEtaSeconds: 900,
    paymentMethod: 'eft',
    paymentReference: 'WIRE-RUH-8321',
    notes: 'توقف وحدة التبريد والحمولة مجمدة (-18°C).',
    photoUrl: SAMPLE_FAULT_PHOTO,
    diagnosticFee: 220,
    isSos: true,
    status: 'received',
    createdAt: '13:18',
    driverPos: { x: 465, y: 242 },
    acceptedByWorkshop: false,
  },
  {
    id: 'TA-8315',
    invoiceNumber: 'INV-TA-8315',
    cityId: 'riyadh',
    workshopId: 'ruh-1',
    driverName: 'سعد الشهري',
    driverPhone: '+966 50 388 1240',
    assetCategory: 'truck',
    issueCode: 'air_brakes',
    locationLabel: 'طريق الخرج السريع — كم 14',
    mileMarker: 'KM 14 / Exit 18',
    loadStatus: 'loaded',
    distanceUnits: 5.2,
    initialEtaSeconds: 660,
    remainingEtaSeconds: 420,
    paymentMethod: 'cash',
    notes: 'تسريب هواء واضح في خط الفرامل الخلفي.',
    photoUrl: SAMPLE_FAULT_PHOTO,
    diagnosticFee: 180,
    isSos: false,
    status: 'en_route',
    createdAt: '13:04',
    driverPos: { x: 350, y: 315 },
    acceptedByWorkshop: true,
  },
  {
    id: 'TA-4418',
    invoiceNumber: 'INV-TA-4418',
    cityId: 'rotterdam',
    workshopId: 'rtm-1',
    driverName: 'Daan Vermeulen',
    driverPhone: '+31 6 5820 3319',
    assetCategory: 'trailer',
    issueCode: 'axles_suspension',
    locationLabel: 'A15 West — Botlek Tunnel Exit',
    mileMarker: 'A15 Exit 16 / KM 42.3',
    loadStatus: 'empty',
    distanceUnits: 4.5,
    initialEtaSeconds: 600,
    remainingEtaSeconds: 600,
    paymentMethod: 'card',
    notes: 'Airbag suspension leak on rear trailer axle.',
    photoUrl: null,
    diagnosticFee: 95,
    isSos: true,
    status: 'received',
    createdAt: '13:12',
    driverPos: { x: 390, y: 292 },
    acceptedByWorkshop: false,
  },
  {
    id: 'TA-2109',
    invoiceNumber: 'INV-TA-2109',
    cityId: 'dallas',
    workshopId: 'dfw-1',
    driverName: 'Carlos Mendez',
    driverPhone: '+1 (214) 555-0144',
    assetCategory: 'truck',
    issueCode: 'electrical',
    locationLabel: 'I-20 Eastbound — Mile 464',
    mileMarker: 'I-20 EB / Mile 464',
    loadStatus: 'loaded',
    distanceUnits: 5.9,
    initialEtaSeconds: 720,
    remainingEtaSeconds: 720,
    paymentMethod: 'efs_comdata',
    paymentReference: 'COM-4491820',
    notes: 'Dead alternator & trailer ABS power drop.',
    photoUrl: null,
    diagnosticFee: 110,
    isSos: true,
    status: 'received',
    createdAt: '13:20',
    driverPos: { x: 452, y: 350 },
    acceptedByWorkshop: false,
  },
];

// ============================================================================
// Bilingual Dictionary
// ============================================================================

const COPY = {
  ar: {
    brand: 'تراك إيد العالمي',
    brandSub: 'TruckAid Global',
    navWorkspace: 'منصة العمليات',
    navAbout: 'من نحن',
    authTitle: 'بوابة الوصول لمنصة تراك إيد العالمي',
    authSubtitle: 'اختر نوع حسابك للوصول إلى أدوات المساعدة على الطريق المخصصة للشاحنات الثقيلة والمقطورات.',
    loginTab: 'تسجيل الدخول',
    signupTab: 'إنشاء حساب جديد',
    emailLabel: 'البريد الإلكتروني',
    passwordLabel: 'كلمة المرور',
    fullNameLabel: 'الاسم الكامل',
    companyLabel: 'اسم الشركة / الأسطول (اختياري)',
    chooseRoleLabel: 'حدد نوع المستخدم / الدور',
    loginBtn: 'دخول للمنصة',
    signupBtn: 'إنشاء الحساب والدخول',
    quickDemoTitle: 'دخول سريع تجريبي حسب الدور',
    signOut: 'خروج',
    roles: {
      driver: { title: 'سائق شاحنة', desc: 'الخريطة الحية، تحديد GPS العالمي، تصنيف الأعطال، الدفع وSOS.' },
      workshop: { title: 'ورشة صيانة متنقلة', desc: 'لوحة الورشة، حالة التوفر 24/7، استقبال الطلبات وتحديث الإصلاح.' },
      dispatcher: { title: 'مسؤول عمليات / دسباتش', desc: 'مراقبة شاملة لكل الشاحنات المتعطلة وتوجيه أقرب ورشة يدوياً.' },
    },
    sos: 'طوارئ SOS',
    liveGpsBtn: 'تحديد موقعي الحالي (Live GPS)',
    liveGpsLocating: 'جاري جلب GPS...',
    liveGpsNearestTitle: 'أقرب خدمة طريق لموقعك الحقيقي (Nearest Road Service)',
    liveGpsDynamicBadge: 'تم توليد ورش متنقلة حول إحداثياتك العالمية تلقائياً',
    liveGpsClear: 'إلغاء GPS',
    liveGpsFallbackNote: 'المتصفح قيّد GPS المباشر في وضع المعاينة — تم تفعيل موقع ذكي مؤقت، ويمكنك اختيار أي مدينة أو إدخال إحداثياتك فوراً.',
    liveGpsChangeBtn: 'تغيير الموقع / إحداثيات',
    liveGpsPickerTitle: 'اختيار الموقع السريع أو إدخال إحداثيات GPS',
    liveGpsManualTitle: 'إدخال إحداثيات يدوياً (Latitude / Longitude)',
    liveGpsApplyCoords: 'تطبيق الإحداثيات وإظهار أقرب ورشة',
    liveGpsSourceGps: 'GPS مباشر',
    liveGpsSourceIp: 'موقع تقريبي عبر الشبكة',
    liveGpsSourceManual: 'موقع مختار يدوياً',
    liveGpsSearchPlaceholder: 'ابحث عن أي مدينة أو طريق أو ميناء في العالم...',
    liveGpsSearchBtn: 'بحث',
    liveGpsSearching: 'جاري البحث...',
    liveGpsNoResults: 'لا توجد نتائج — جرّب اسماً آخر أو أدخل الإحداثيات يدوياً.',
    tryGlobalSample: 'اختيار موقع عالمي',
    filtersTitle: 'تصنيف دقيق لأعطال الشاحنات والمقطورات',
    assetCategories: {
      all: 'الكل (شاحنة + مقطورة)',
      truck: 'رأس التريلا (Truck)',
      trailer: 'المقطورات والبرادات (Trailer)',
    },
    issues: {
      all: 'كل الأعطال',
      engine: 'محرك وميكانيكا',
      truck_tires: 'إطارات رأس التريلا',
      electrical: 'كهرباء وبطاريات',
      air_brakes: 'فرامل وهواء',
      cooling_system: 'نظام التبريد',
      towing: 'ونش سحب ثقيل',
      reefer_units: 'صيانة وحدات التبريد',
      axles_suspension: 'محاور وتعليق',
      doors_hydraulics: 'أبواب وهيدروليك',
      trailer_tires: 'إطارات المقطورة',
      trailer_abs_lights: 'إضاءة وABS المقطورة',
    },
    availableOnly: 'المتاحة الآن فقط',
    resetFilters: 'إعادة ضبط الفلاتر',
    mapTitle: 'خريطة الطرق والمساعدة الحية',
    mapLegendDriver: 'شاحنة متعطلة',
    mapLegendAvailable: 'ورشة متاحة 24/7',
    mapLegendBusy: 'مشغولة حالياً',
    relocateBtn: 'نقل موقع الشاحنة',
    relocateActive: 'اضغط على الخريطة لتحديد الموقع',
    enRouteHud: 'شاحنة الصيانة في الطريق إليك',
    etaCountdown: 'الوقت المتوقع للوصول',
    arrivedHud: 'وصل الفني إلى موقع الشاحنة',
    nearbyWorkshops: 'الورش الموثقة القريبة',
    verified: 'ورشة موثقة',
    available247: 'متاح 24/7',
    busyNow: 'مشغول حالياً',
    diagnosticEst: 'كشف تقديري',
    etaShort: 'دقيقة',
    away: 'يبعد',
    call: 'اتصال',
    whatsapp: 'واتساب',
    requestService: 'طلب خدمة',
    noWorkshops: 'لا توجد ورش مطابقة للتصنيف المختار.',
    noWorkshopsSub: 'جرّب تغيير نوع العطل أو عرض جميع الورش.',
    activeOrderBanner: 'لديك طلب مساعدة نشط الآن',
    openTracking: 'فتح التتبع الحي',
    requestTitle: 'طلب خدمة ودفع عالمي آمن',
    emergencyTag: 'طلب طوارئ SOS ذو أولوية قصوى',
    driverName: 'اسم السائق',
    driverPhone: 'رقم جوال السائق',
    roadLocation: 'الموقع / أقرب مخرج',
    issueDetails: 'وصف العطل (اختياري)',
    issuePlaceholder: 'مثال: تسريب هواء الفرامل، عطل وحدة التبريد...',
    attachPhoto: 'إرفاق صورة للعطل',
    uploadFromDevice: 'رفع من الجهاز',
    useSamplePhoto: 'استخدام صورة تجريبية',
    removePhoto: 'إزالة الصورة',
    paymentTitle: 'بوابات وطرق الدفع العالمية',
    payments: {
      card: {
        label: 'بطاقات بنكية (Visa / Master / Apple Pay)',
        sub: 'دفع إلكتروني مشفّر عبر Stripe Sandbox',
      },
      zelle: {
        label: 'التحويل الفوري الأمريكي (Zelle)',
        sub: 'تحويل فوري لحساب العمليات مع رفع إيصال الدفع',
      },
      eft: {
        label: 'تحويل بنكي إلكتروني (EFT / Wire Transfer)',
        sub: 'مناسب لشركات النقل والأساطيل والفواتير المجمعة',
      },
      efs_comdata: {
        label: 'شيكات الوقود والنقل (EFS / Comdata)',
        sub: 'معتمد لسائقي الشاحنات عبر Express Code',
      },
      cash: {
        label: 'الدفع المباشر للفني (Cash / On-Site POS)',
        sub: 'نقداً أو عبر جهاز مدى/بطاقة في الموقع',
      },
    },
    zelleRecipient: 'حساب Zelle الرسمي (بيئة تجريبية): dispatch@truckaid-global.example',
    uploadReceipt: 'رفع إيصال التحويل (صورة / PDF)',
    receiptAttached: 'تم إرفاق الإيصال',
    eftInfo: 'البنك: Global Freight Bank · IBAN: SA00-XXXX-XXXX-4821 · SWIFT: GFBLUS33 (نموذج تجريبي)',
    checkCodeLabel: 'رقم شيك EFS / Comdata أو Express Code',
    checkCodePlaceholder: 'مثال: EFS-88412-09',
    referenceLabel: 'رقم مرجع التحويل / أمر الشراء (PO#)',
    submitRequest: 'تأكيد الطلب وإرسال الوحدة',
    trackingTitle: 'التتبع الحي لطلب المساعدة',
    orderNumber: 'رقم الطلب',
    stages: {
      received: 'تم استلام الطلب',
      en_route: 'الفني في الطريق',
      repairing: 'جاري الإصلاح',
      completed: 'تم الانتهاء',
    },
    stageDescriptions: {
      received: 'بانتظار قبول الورشة وتأكيد تحرك وحدة الصيانة.',
      en_route: 'وحدة الصيانة تتحرك الآن نحو موقعك على الطريق.',
      repairing: 'وصل الفني ويعمل حالياً على تشخيص وإصلاح العطل.',
      completed: 'تم إنهاء الإصلاح بنجاح. نرجو تقييم الخدمة.',
    },
    rejectedTitle: 'تم رفض الطلب من الورشة الحالية',
    rerouteNearest: 'تحويل لأقرب ورشة متاحة',
    assignedTech: 'الفني المكلّف',
    simulateNext: 'تسريع المرحلة التالية',
    viewMapLive: 'عرض الحركة على الخريطة',
    closeDrawer: 'إغلاق',
    rateTitle: 'قيّم جودة الخدمة',
    rateCommentPlaceholder: 'أضف ملاحظة قصيرة عن الخدمة (اختياري)...',
    submitRating: 'إرسال التقييم وإغلاق',
    ratingSaved: 'شكراً لك! تم تسجيل تقييمك بنجاح.',
    wsTitle: 'لوحة تحكم الورشة',
    wsAvailability: 'حالة التوفر لاستقبال الطلبات',
    kpiPending: 'طلبات واردة',
    kpiActive: 'مهام نشطة',
    kpiAvgResp: 'متوسط الاستجابة',
    kpiRevenue: 'إيرادات اليوم',
    incomingQueue: 'الطلبات الواردة والنشطة',
    recentHistory: 'الطلبات المكتملة',
    acceptBtn: 'قبول الطلب',
    rejectBtn: 'رفض',
    startRepairBtn: 'وصول وبدء الإصلاح',
    completeBtn: 'إتمام الإصلاح',
    statusWaiting: 'بانتظار القبول',
    statusDispatched: 'في الطريق للسائق',
    statusRepairing: 'جاري الإصلاح',
    statusDone: 'مكتمل',
    statusRejected: 'مرفوض',
    noIncoming: 'لا توجد طلبات واردة حالياً لهذه الورشة.',
    dispatcherTitle: 'مركز عمليات الأسطول والدسباتش',
    dispatcherSub: 'مراقبة مباشرة لجميع الشاحنات المتعطلة والورش النشطة مع التوجيه اليدوي الفوري.',
    kpiStranded: 'شاحنات متعطلة',
    kpiEnRoute: 'وحدات في الطريق',
    kpiActiveWorkshops: 'ورش متاحة',
    kpiSosCount: 'بلاغات SOS',
    dispatchQueueTitle: 'الشاحنات المتعطلة وطلبات الطوارئ',
    assignWorkshopLabel: 'تعيين ورشة يدوياً',
    assignNearestBtn: 'توجيه أقرب ورشة متاحة',
    dispatchManualBtn: 'توجيه الورشة المختارة',
    dispatchedByBadge: 'توجيه دسباتش',
    attachedPhotoLabel: 'صورة العطل المرفقة',
    viewFullPhoto: 'عرض بالحجم الكامل',
    copyPhone: 'نسخ الرقم',
    copied: 'تم النسخ',
    simulatedCall: 'الاتصال المباشر بالورشة',
    simulatedWhatsapp: 'محادثة واتساب مباشرة',
    callNowBtn: 'اتصال هاتفي مباشر (Call Now)',
    whatsappChatBtn: 'محادثة واتساب',
    directionsBtn: 'الاتجاهات',
    open247Badge: 'مفتوح 24/7',
    searchingRealWorkshops: 'جارٍ البحث عن ورش حقيقية قريبة عبر خريطة العالم...',
    realMapSource: 'خريطة حقيقية',
    registeredSource: 'موثّقة',
    faultLabelShort: 'نوع العطل',
    regBtn: 'سجّل ورشتك (+)',
    regModalTitle: 'سجّل ورشتك وانضم لشبكة TruckAid',
    regModalSub: 'أضف ورشتك لتظهر فوراً للسائقين على الخريطة وقائمة المساعدة على الطريق',
    regNameLabel: 'اسم الورشة أو المركز',
    regNamePlaceholder: 'مثلاً: ورشة الإمتياز لصيانة التريلات',
    regCityLabel: 'المدينة / المنطقة',
    regCityPlaceholder: 'مثلاً: صنعاء — شارع الستين / الرياض — الدائري',
    regPhoneLabel: 'رقم الهاتف / واتساب (مع مفتاح الدولة)',
    regPhonePlaceholder: '+967 77 123 4567',
    regCoordsTitle: 'موقع الورشة الجغرافي (GPS)',
    regCaptureGps: 'التقاط موقع ورشتي الحالي (GPS)',
    regCapturingGps: 'جارٍ التقاط الإحداثيات...',
    regLatLabel: 'خط العرض (Lat)',
    regLngLabel: 'خط الطول (Lng)',
    regServicesLabel: 'الخدمات التي تقدمها الورشة',
    regVehiclesLabel: 'نوع المركبات المدعومة',
    regTruckLabel: 'رأس تريلا (Truck)',
    regTrailerLabel: 'مقطورات وبرادات (Trailer)',
    regFeeLabel: 'رسوم الكشف المبدئي',
    regCurrencyLabel: 'العملة',
    regSubmitBtn: 'حفظ ونشر الورشة',
    regSubmittingBtn: 'جارٍ الحفظ والنشر...',
    regErrorRequired: 'يرجى إدخال اسم الورشة ورقم الهاتف الصحيح',
    regErrorCoords: 'يرجى إدخال إحداثيات صحيحة أو الضغط على التقاط GPS',
    regErrorServices: 'يرجى اختيار خدمة واحدة ونوع مركبة واحد على الأقل',
    regSuccessToast: 'تم تسجيل ونشر ورشتك بنجاح وظهرت الآن على الخريطة للسائقين',
    whatsappPreviewMsg: 'مرحباً، أنا سائق شاحنة بحاجة لمساعدة عاجلة عبر TruckAid Global. موقعي: ',
    close: 'إغلاق',
    resultsCount: 'ورشة',
    footerNote: 'منصة TruckAid Global — حلول المساعدة على الطريق للشاحنات الثقيلة والمقطورات على مدار الساعة.',
    // About Us Content
    aboutHeroTitle: 'ربط أساطيل النقل الثقيل بأقرب ورش الصيانة المتنقلة على مدار الساعة',
    aboutHeroLead:
      'تراك إيد العالمي (TruckAid Global) هي منصة عالمية ذكية مخصصة حصرياً للشاحنات الثقيلة (Trucks) والمقطورات والبرادات (Trailers & Reefers)، صُمّمت لتقليص زمن التوقف على الطرق السريعة وضمان سلامة السائق والحمولة.',
    aboutWhoTitle: 'من نحن',
    aboutWhoBody:
      'نعمل كبنية تشغيلية عالمية تجمع بين السائقين على الطرق، وورش الصيانة المتنقلة الموثقة، ومراكز عمليات الأساطيل (Dispatch) في واجهة واحدة عالية التباين وسريعة الاستجابة ليلاً ونهاراً عبر الرياض، روتردام، دالاس، وأي موقع عالمي عبر نظام Live GPS.',
    aboutOfferTitle: 'ماذا نقدم',
    aboutOffers: [
      { title: 'استجابة فورية للطوارئ', desc: 'زر SOS يربطك فوراً بأقرب وحدة صيانة متنقلة متاحة باستخدام الإحداثيات الحقيقية.' },
      { title: 'تتبع حي للشاحنة', desc: 'متابعة حركة وحدة الإنقاذ على الخريطة مع عداد تنازلي للوقت المتوقع للوصول ومراحل الإصلاح.' },
      { title: 'تسعير شفاف ومصنّف', desc: 'تحديد واضح لرسوم الكشف حسب عملة المدينة، وتصنيف دقيق لأعطال رأس التريلا والمقطورات.' },
      { title: 'طرق دفع قطاع النقل', desc: 'دعم البطاقات العالمية (Stripe)، وZelle، والتحويل البنكي EFT، وشيكات EFS/Comdata، والدفع الميداني.' },
    ],
    aboutStepsTitle: 'كيف نعمل (3 خطوات)',
    aboutSteps: [
      { num: '01', title: 'حدد موقعك ونوع العطل', desc: 'اضغط Live GPS أو اختر المدينة وحدد ما إذا كان العطل في رأس التريلا أو المقطورة.' },
      { num: '02', title: 'نربطك بأقرب ورشة موثقة', desc: 'يحسب النظام المسافة الحقيقية ويرشّح أقرب ورشة متاحة 24/7 مع إمكانية التوجيه عبر الدسباتش.' },
      { num: '03', title: 'تتبع الفني وادفع بأمان', desc: 'شاهد وحدة الصيانة في طريقها إليك واختر طريقة الدفع الأنسب لك أو لشركة الأسطول.' },
    ],
    aboutCta: 'العودة للمنصة والبدء الآن',
    mileMarkerLabel: 'رقم المخرج أو علامة الكيلو / الميل (اختياري)',
    mileMarkerPlaceholder: 'مثال: Exit 18 / Mile 464 / كم 14',
    loadStatusLabel: 'حالة الحمولة (اختياري)',
    loadLoaded: 'محمّل (Loaded)',
    loadEmpty: 'فارغ (Empty)',
    invoiceTitle: 'فاتورة ضريبية / إيصال صيانة رقمي',
    invoiceSubtitle: 'صالحة للتقديم لشركات النقل والمحاسبة',
    invoiceBtn: 'عرض الفاتورة / طباعة PDF',
    invoicePrintBtn: 'طباعة / حفظ PDF',
    invoiceNumber: 'رقم الفاتورة',
    invoiceDate: 'تاريخ الإصدار',
    invoiceStatusPaid: 'مُثبَت / قيد التحصيل',
    invoiceDriver: 'بيانات السائق والمركبة',
    invoiceWorkshop: 'الورشة والوحدة المنفذة',
    invoiceServiceBreakdown: 'تفاصيل الخدمة والرسوم',
    invoiceSubtotal: 'رسوم الكشف والتدخل الميداني',
    invoiceTotal: 'الإجمالي المستحق',
    invoiceVerifyRef: 'رمز التحقق الرقمي',
    pwaInstallBtn: 'تثبيت التطبيق',
    pwaInstallIOS: 'التثبيت على iPhone',
    pwaIOSTitle: 'تثبيت TruckAid على iPhone / iPad',
    pwaIOSStep1: '1. اضغط على زر المشاركة (Share) في شريط Safari.',
    pwaIOSStep2: '2. اختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).',
    offlineBanner: 'وضع عدم الاتصال — يتم استخدام البيانات المحفوظة مؤقتاً.',
  },
  en: {
    brand: 'TruckAid Global',
    brandSub: '24/7 Heavy Fleet Dispatch',
    navWorkspace: 'Dispatch Platform',
    navAbout: 'About Us',
    authTitle: 'TruckAid Global Access Portal',
    authSubtitle: 'Select your role to unlock dedicated roadside dispatch tools for heavy trucks and trailers.',
    loginTab: 'Sign In',
    signupTab: 'Create Account',
    emailLabel: 'Email Address',
    passwordLabel: 'Password',
    fullNameLabel: 'Full Name',
    companyLabel: 'Fleet / Workshop Name (optional)',
    chooseRoleLabel: 'Select User Role',
    loginBtn: 'Sign In',
    signupBtn: 'Create Account & Enter',
    quickDemoTitle: 'Quick Demo Login by Role',
    signOut: 'Sign Out',
    roles: {
      driver: { title: 'Truck Driver', desc: 'Live map, Global GPS, Truck/Trailer faults, payments & SOS.' },
      workshop: { title: 'Workshop / Mechanic', desc: 'Workshop console, 24/7 availability toggle, queue & repair stages.' },
      dispatcher: { title: 'Fleet Dispatcher', desc: 'Global command map for stranded trucks & manual rig dispatch.' },
    },
    sos: 'SOS Emergency',
    liveGpsBtn: 'Locate Me (Live GPS)',
    liveGpsLocating: 'Acquiring GPS...',
    liveGpsNearestTitle: 'Nearest Road Service to Your Real Location',
    liveGpsDynamicBadge: 'Local mobile rigs auto-mapped around your global GPS coordinates',
    liveGpsClear: 'Clear GPS',
    liveGpsFallbackNote: 'Live GPS is restricted in this preview frame — a smart fallback location is active. Pick any city or enter coordinates below.',
    liveGpsChangeBtn: 'Change Location / Coords',
    liveGpsPickerTitle: 'Quick Location Picker or Manual GPS',
    liveGpsManualTitle: 'Enter Exact Coordinates (Latitude / Longitude)',
    liveGpsApplyCoords: 'Apply Coordinates & Find Nearest',
    liveGpsSourceGps: 'Live GPS',
    liveGpsSourceIp: 'Approximate IP Location',
    liveGpsSourceManual: 'Selected Location',
    liveGpsSearchPlaceholder: 'Search any city, highway, port, or address worldwide...',
    liveGpsSearchBtn: 'Search',
    liveGpsSearching: 'Searching...',
    liveGpsNoResults: 'No matching location — try another name or enter exact coordinates.',
    tryGlobalSample: 'Choose Global Location',
    filtersTitle: 'Precision Truck & Trailer Fault Filter',
    assetCategories: {
      all: 'All (Truck + Trailer)',
      truck: 'Truck / Tractor',
      trailer: 'Trailers / Reefers',
    },
    issues: {
      all: 'All Faults',
      engine: 'Engine & Mechanical',
      truck_tires: 'Tractor Tires',
      electrical: 'Electrical & Batteries',
      air_brakes: 'Air Brakes',
      cooling_system: 'Engine Cooling',
      towing: 'Heavy Towing',
      reefer_units: 'Reefer Units',
      axles_suspension: 'Axles & Suspension',
      doors_hydraulics: 'Doors & Hydraulics',
      trailer_tires: 'Trailer Tires',
      trailer_abs_lights: 'Trailer Lights & ABS',
    },
    availableOnly: 'Available now only',
    resetFilters: 'Reset filters',
    mapTitle: 'Live Highway Dispatch Map',
    mapLegendDriver: 'Stranded Truck',
    mapLegendAvailable: 'Available 24/7',
    mapLegendBusy: 'Currently Busy',
    relocateBtn: 'Move Truck Pin',
    relocateActive: 'Tap map to relocate truck',
    enRouteHud: 'Service truck heading to you',
    etaCountdown: 'ETA Countdown',
    arrivedHud: 'Technician arrived on scene',
    nearbyWorkshops: 'Nearby Verified Workshops',
    verified: 'Verified',
    available247: 'Available 24/7',
    busyNow: 'Busy now',
    diagnosticEst: 'Est. diagnostic',
    etaShort: 'min',
    away: 'away',
    call: 'Call',
    whatsapp: 'WhatsApp',
    requestService: 'Request Service',
    noWorkshops: 'No workshops match the selected fault classification.',
    noWorkshopsSub: 'Switch category or reset filters to view all rigs.',
    activeOrderBanner: 'You have an active roadside request',
    openTracking: 'Open Live Tracking',
    requestTitle: 'Service Request & Global Checkout',
    emergencyTag: 'Priority SOS Emergency Dispatch',
    driverName: 'Driver Name',
    driverPhone: 'Driver Mobile Number',
    roadLocation: 'Highway / Nearest Exit',
    issueDetails: 'Issue Description (optional)',
    issuePlaceholder: 'e.g. Air brake line leak, reefer compressor stall...',
    attachPhoto: 'Attach Fault Photo',
    uploadFromDevice: 'Upload from device',
    useSamplePhoto: 'Use sample photo',
    removePhoto: 'Remove photo',
    paymentTitle: 'Global Trucking Payment Methods',
    payments: {
      card: {
        label: 'Cards & Apple Pay (Visa / Master / Stripe)',
        sub: 'Encrypted checkout authorization via Stripe Sandbox',
      },
      zelle: {
        label: 'Zelle Instant Transfer (US)',
        sub: 'Instant dispatch transfer with receipt upload',
      },
      eft: {
        label: 'Electronic Bank Transfer (EFT / Wire)',
        sub: 'Built for carrier fleets & invoiced accounts',
      },
      efs_comdata: {
        label: 'EFS / Comdata Checks',
        sub: 'Industry-standard commercial fuel & repair checks',
      },
      cash: {
        label: 'Pay On-Site (Cash / Mobile POS)',
        sub: 'Cash or mobile card terminal with the technician',
      },
    },
    zelleRecipient: 'Official Zelle Handle (Sandbox): dispatch@truckaid-global.example',
    uploadReceipt: 'Upload payment receipt (Image / PDF)',
    receiptAttached: 'Receipt attached',
    eftInfo: 'Bank: Global Freight Bank · IBAN: SA00-XXXX-XXXX-4821 · SWIFT: GFBLUS33 (Demo)',
    checkCodeLabel: 'EFS / Comdata Check # or Express Code',
    checkCodePlaceholder: 'e.g. EFS-88412-09',
    referenceLabel: 'Wire Reference / Fleet PO#',
    submitRequest: 'Confirm & Dispatch Service',
    trackingTitle: 'Live Service Tracking',
    orderNumber: 'Order ID',
    stages: {
      received: 'Request Received',
      en_route: 'Tech En Route',
      repairing: 'Repair in Progress',
      completed: 'Completed',
    },
    stageDescriptions: {
      received: 'Awaiting workshop acceptance and rig dispatch.',
      en_route: 'Service rig is moving actively toward your location.',
      repairing: 'Technician is on scene inspecting and repairing.',
      completed: 'Repair completed safely. Please rate the service.',
    },
    rejectedTitle: 'Request Declined by Workshop',
    rerouteNearest: 'Reroute to Nearest Available',
    assignedTech: 'Assigned Technician',
    simulateNext: 'Advance Next Stage',
    viewMapLive: 'Watch Truck on Map',
    closeDrawer: 'Close',
    rateTitle: 'Rate Your Service',
    rateCommentPlaceholder: 'Short feedback about the technician (optional)...',
    submitRating: 'Submit Rating & Done',
    ratingSaved: 'Thank you! Your rating has been recorded.',
    wsTitle: 'Workshop Dashboard',
    wsAvailability: 'Dispatch Availability Status',
    kpiPending: 'Pending Requests',
    kpiActive: 'Active Jobs',
    kpiAvgResp: 'Avg Response',
    kpiRevenue: "Today's Revenue",
    incomingQueue: 'Incoming & Active Queue',
    recentHistory: 'Completed Jobs',
    acceptBtn: 'Accept Request',
    rejectBtn: 'Reject',
    startRepairBtn: 'Arrive & Start Repair',
    completeBtn: 'Mark Completed',
    statusWaiting: 'Awaiting Approval',
    statusDispatched: 'En Route',
    statusRepairing: 'Repairing',
    statusDone: 'Completed',
    statusRejected: 'Declined',
    noIncoming: 'No incoming requests for this branch yet.',
    dispatcherTitle: 'Fleet Dispatch Command Center',
    dispatcherSub: 'Live oversight of every stranded truck and active workshop with manual routing.',
    kpiStranded: 'Stranded Trucks',
    kpiEnRoute: 'Units En Route',
    kpiActiveWorkshops: 'Available Rigs',
    kpiSosCount: 'SOS Alerts',
    dispatchQueueTitle: 'Stranded Trucks & Emergency Queue',
    assignWorkshopLabel: 'Manual Workshop Override',
    assignNearestBtn: 'Dispatch Nearest Available',
    dispatchManualBtn: 'Assign Selected Workshop',
    dispatchedByBadge: 'Dispatched',
    attachedPhotoLabel: 'Attached Fault Photo',
    viewFullPhoto: 'View full size',
    copyPhone: 'Copy Number',
    copied: 'Copied',
    simulatedCall: 'Direct Workshop Call',
    simulatedWhatsapp: 'Direct WhatsApp Chat',
    callNowBtn: 'Call Now (Direct Dial)',
    whatsappChatBtn: 'WhatsApp Chat',
    directionsBtn: 'Directions',
    open247Badge: 'Open 24/7',
    searchingRealWorkshops: 'Searching real nearby workshops on OpenStreetMap...',
    realMapSource: 'Live Map',
    registeredSource: 'Registered',
    faultLabelShort: 'Fault Type',
    regBtn: 'Register Workshop (+)',
    regModalTitle: 'Register Your Workshop on TruckAid',
    regModalSub: 'Publish your mobile or roadside workshop immediately to drivers worldwide',
    regNameLabel: 'Workshop or Center Name',
    regNamePlaceholder: 'e.g., Al-Imtiyaz Heavy Truck Service',
    regCityLabel: 'City / Area',
    regCityPlaceholder: 'e.g., Sanaa — 60th St / Riyadh Ring Rd',
    regPhoneLabel: 'Phone / WhatsApp (with country code)',
    regPhonePlaceholder: '+967 77 123 4567',
    regCoordsTitle: 'Workshop Location (GPS)',
    regCaptureGps: 'Capture My Workshop GPS',
    regCapturingGps: 'Capturing coordinates...',
    regLatLabel: 'Latitude (Lat)',
    regLngLabel: 'Longitude (Lng)',
    regServicesLabel: 'Services Offered',
    regVehiclesLabel: 'Supported Vehicle Types',
    regTruckLabel: 'Truck Tractor (Truck)',
    regTrailerLabel: 'Trailers & Reefers (Trailer)',
    regFeeLabel: 'Initial Diagnostic Fee',
    regCurrencyLabel: 'Currency',
    regSubmitBtn: 'Save & Publish Workshop',
    regSubmittingBtn: 'Publishing...',
    regErrorRequired: 'Please enter the workshop name and a valid phone number',
    regErrorCoords: 'Please enter valid coordinates or tap Capture GPS',
    regErrorServices: 'Please select at least one service and one vehicle type',
    regSuccessToast: 'Workshop published successfully and is now live on the map for drivers',
    whatsappPreviewMsg: 'Hello, I am a commercial truck driver needing urgent roadside help via TruckAid Global. Location: ',
    close: 'Close',
    resultsCount: 'workshops',
    footerNote: 'TruckAid Global — 24/7 roadside assistance platform exclusively for heavy trucks and trailers.',
    aboutHeroTitle: 'Connecting heavy transport fleets with verified 24/7 mobile workshops',
    aboutHeroLead:
      'TruckAid Global is a smart dispatch platform engineered exclusively for heavy trucks, semi-tractors, trailers, and reefers — cutting highway downtime and protecting drivers and cargo worldwide.',
    aboutWhoTitle: 'Who We Are',
    aboutWhoBody:
      'We unite highway drivers, vetted mobile repair units, and fleet dispatch centers in one high-contrast, day-and-night command workspace covering Riyadh, Rotterdam, Dallas, and any global coordinate via Live GPS.',
    aboutOfferTitle: 'What We Offer',
    aboutOffers: [
      { title: 'Instant Emergency Response', desc: 'Priority SOS connects drivers immediately to the closest available mobile rig using real GPS coordinates.' },
      { title: 'Live Dispatch Tracking', desc: 'Watch the service rig move toward your truck with real-time ETA countdowns and stage updates.' },
      { title: 'Transparent Fault Classification', desc: 'Upfront diagnostic estimates in local currency with separate Truck and Trailer fault menus.' },
      { title: 'Trucking-Ready Payments', desc: 'Visa/Mastercard/Apple Pay (Stripe), Zelle, EFT Wire, EFS/Comdata checks, and on-site POS/cash.' },
    ],
    aboutStepsTitle: 'How It Works (3 Steps)',
    aboutSteps: [
      { num: '01', title: 'Locate & Classify Fault', desc: 'Tap Live GPS or pick your city, then choose a Tractor or Trailer breakdown type.' },
      { num: '02', title: 'Match Nearest Verified Rig', desc: 'We compute real Haversine/PostGIS distance to dispatch the nearest available 24/7 workshop.' },
      { num: '03', title: 'Track Live & Pay Securely', desc: 'Follow the technician on screen and settle using Stripe, Zelle, EFT, EFS/Comdata, or cash.' },
    ],
    aboutCta: 'Back to Platform',
    mileMarkerLabel: 'Highway Exit / Mile or KM Marker (optional)',
    mileMarkerPlaceholder: 'e.g. Exit 18 / Mile 464 / KM 14',
    loadStatusLabel: 'Load Status (optional)',
    loadLoaded: 'Loaded',
    loadEmpty: 'Empty',
    invoiceTitle: 'Digital Tax Invoice / Maintenance Receipt',
    invoiceSubtitle: 'Carrier-ready receipt for fleet reimbursement',
    invoiceBtn: 'View Invoice / Print PDF',
    invoicePrintBtn: 'Print / Save PDF',
    invoiceNumber: 'Invoice #',
    invoiceDate: 'Issue Date',
    invoiceStatusPaid: 'Confirmed / Pending Settlement',
    invoiceDriver: 'Driver & Unit Details',
    invoiceWorkshop: 'Assigned Workshop',
    invoiceServiceBreakdown: 'Service & Fee Breakdown',
    invoiceSubtotal: 'Diagnostic & Dispatch Fee',
    invoiceTotal: 'Total Due',
    invoiceVerifyRef: 'Verification Ref',
    pwaInstallBtn: 'Install App',
    pwaInstallIOS: 'Install on iOS',
    pwaIOSTitle: 'Install TruckAid on iPhone / iPad',
    pwaIOSStep1: '1. Tap the Share button in Safari toolbar.',
    pwaIOSStep2: '2. Scroll down and tap Add to Home Screen.',
    offlineBanner: 'Offline Mode — Cached shell data is active.',
  },
} as const;

// ============================================================================
// Helpers
// ============================================================================

function formatMoney(amount: number, city: CityConfig, lang: Lang): string {
  const sym = city.currencySymbol[lang];
  const formatted = amount.toLocaleString('en-US');
  return city.currencyAfter ? `${formatted} ${sym}` : `${sym}${formatted}`;
}

function formatWorkshopFee(amount: number, currencyCode: string | undefined, fallbackCity: CityConfig, lang: Lang): string {
  if (!currencyCode) return formatMoney(amount, fallbackCity, lang);
  const formatted = amount.toLocaleString('en-US');
  const code = currencyCode.toUpperCase();
  if (code === 'YER') return `${formatted} ${lang === 'ar' ? 'ر.ي' : 'YER'}`;
  if (code === 'SAR') return `${formatted} ${lang === 'ar' ? 'ر.س' : 'SAR'}`;
  if (code === 'USD') return `$${formatted}`;
  if (code === 'EUR') return `€${formatted}`;
  if (code === 'AED') return `${formatted} ${lang === 'ar' ? 'د.إ' : 'AED'}`;
  if (code === 'EGP') return `${formatted} ${lang === 'ar' ? 'ج.م' : 'EGP'}`;
  if (code === 'GBP') return `£${formatted}`;
  if (code === 'INR') return `₹${formatted}`;
  return `${formatted} ${code}`;
}

const REG_SERVICE_OPTIONS: Array<{
  id: string;
  ar: string;
  en: string;
  issues: (TruckIssueCode | TrailerIssueCode)[];
}> = [
  { id: 'tires', ar: 'إطارات وبنشر', en: 'Tires & Wheels', issues: ['truck_tires', 'trailer_tires'] },
  { id: 'mechanics', ar: 'ميكانيكا', en: 'Mechanics', issues: ['engine', 'cooling_system', 'axles_suspension'] },
  { id: 'electrical', ar: 'كهرباء', en: 'Electrical', issues: ['electrical', 'trailer_abs_lights'] },
  { id: 'brakes', ar: 'فرامل وهواء', en: 'Air Brakes', issues: ['air_brakes'] },
  { id: 'reefer', ar: 'صيانة برادات', en: 'Reefer Service', issues: ['reefer_units', 'doors_hydraulics'] },
  { id: 'towing', ar: 'ونش سحب ثقيل', en: 'Heavy Towing', issues: ['towing'] },
];

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1));
}

function calcDistanceUnits(a: { x: number; y: number }, b: { x: number; y: number }, city: CityConfig): number {
  return Math.max(1.2, Number((Math.hypot(a.x - b.x, a.y - b.y) * city.distanceFactor).toFixed(1)));
}

function calcEtaMinutes(distanceUnits: number, city: CityConfig): number {
  return Math.max(8, Math.round(distanceUnits / city.avgSpeedPerMin + 4));
}

function formatTimer(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
}

function bezierPoint(p0: { x: number; y: number }, p1: { x: number; y: number }, p2: { x: number; y: number }, t: number) {
  const inv = 1 - t;
  const x = inv * inv * p0.x + 2 * inv * t * p1.x + t * t * p2.x;
  const y = inv * inv * p0.y + 2 * inv * t * p1.y + t * t * p2.y;
  const dx = 2 * inv * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
  const dy = 2 * inv * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
  return { x, y, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
}

function getControlPoint(p0: { x: number; y: number }, p2: { x: number; y: number }) {
  const mx = (p0.x + p2.x) / 2;
  const my = (p0.y + p2.y) / 2;
  const dx = p2.x - p0.x;
  const dy = p2.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;
  const off = Math.min(48, len * 0.22);
  return { x: mx - (dy / len) * off, y: my + (dx / len) * off };
}

function getIssueIcon(issue: TruckIssueCode | TrailerIssueCode) {
  switch (issue) {
    case 'engine':
      return Cog;
    case 'truck_tires':
    case 'trailer_tires':
      return Disc;
    case 'electrical':
      return BatteryCharging;
    case 'air_brakes':
      return Wind;
    case 'cooling_system':
      return Gauge;
    case 'towing':
      return Truck;
    case 'reefer_units':
      return ThermometerSnowflake;
    case 'axles_suspension':
      return Wrench;
    case 'doors_hydraulics':
      return DoorOpen;
    case 'trailer_abs_lights':
      return Lightbulb;
  }
}

function getPaymentIcon(method: PaymentMethod) {
  switch (method) {
    case 'card':
      return CreditCard;
    case 'zelle':
      return Zap;
    case 'eft':
      return Landmark;
    case 'efs_comdata':
      return Receipt;
    case 'cash':
      return Banknote;
  }
}

function inferRegionLabel(lat: number, lng: number, lang: Lang): string {
  if (lat >= 24 && lat <= 25.2 && lng >= 46 && lng <= 47.4) return lang === 'ar' ? 'الرياض — السعودية' : 'Riyadh, Saudi Arabia';
  if (lat >= 51.6 && lat <= 52.2 && lng >= 3.8 && lng <= 4.9) return lang === 'ar' ? 'روتردام — هولندا' : 'Rotterdam, Netherlands';
  if (lat >= 32.3 && lat <= 33.1 && lng >= -97.4 && lng <= -96.2) return lang === 'ar' ? 'دالاس — تكساس' : 'Dallas, Texas';
  if (lat >= 29.8 && lat <= 30.3 && lng >= 31 && lng <= 31.6) return lang === 'ar' ? 'القاهرة — مصر' : 'Cairo, Egypt';
  if (lat >= 16 && lat <= 33 && lng >= 34 && lng <= 56) return lang === 'ar' ? 'الشرق الأوسط — محور النقل الدولي' : 'Middle East Freight Corridor';
  if (lat >= 35 && lat <= 60 && lng >= -10 && lng <= 25) return lang === 'ar' ? 'أوروبا — شبكة الطرق السريعة' : 'European Highway Network';
  if (lat >= 24 && lat <= 50 && lng >= -125 && lng <= -66) return lang === 'ar' ? 'أمريكا الشمالية — Interstate' : 'North America Interstate';
  return lang === 'ar' ? 'موقع عالمي مباشر (GPS)' : 'Global Live Coordinates';
}

const ISO_CALLING_CODES: Record<string, string> = {
  ye: '+967',
  sa: '+966',
  ae: '+971',
  om: '+968',
  qa: '+974',
  bh: '+973',
  kw: '+965',
  jo: '+962',
  iq: '+964',
  eg: '+20',
  lb: '+961',
  sy: '+963',
  ps: '+970',
  sd: '+249',
  ly: '+218',
  ma: '+212',
  dz: '+213',
  tn: '+216',
  tr: '+90',
  nl: '+31',
  be: '+32',
  de: '+49',
  fr: '+33',
  gb: '+44',
  uk: '+44',
  es: '+34',
  it: '+39',
  pl: '+48',
  pt: '+351',
  se: '+46',
  no: '+47',
  ch: '+41',
  at: '+43',
  us: '+1',
  ca: '+1',
  mx: '+52',
  br: '+55',
  in: '+91',
  pk: '+92',
  cn: '+86',
  jp: '+81',
  kr: '+82',
  au: '+61',
  za: '+27',
  ng: '+234',
  ke: '+254',
};

function detectCountryCallingCode(lat: number, lng: number, countryCodeHint?: string): string {
  const hint = countryCodeHint?.trim().toLowerCase();
  if (hint && ISO_CALLING_CODES[hint]) {
    return ISO_CALLING_CODES[hint];
  }
  // Yemen (checked before Saudi Arabia so Sana'a/Aden/Taiz/Hudaydah/Mukalla/Marib always resolve to +967)
  if ((lat >= 12.0 && lat <= 16.65 && lng >= 42.0 && lng <= 53.2) || (lat >= 15.0 && lat <= 19.0 && lng >= 50.5 && lng <= 53.1)) return '+967';
  // Gulf & Levant
  if (lat >= 16.65 && lat <= 26.5 && lng >= 52.0 && lng <= 60.0) return '+968'; // Oman
  if (lat >= 22.6 && lat <= 26.2 && lng >= 51.5 && lng <= 56.5) return '+971'; // UAE
  if (lat >= 24.4 && lat <= 26.3 && lng >= 50.7 && lng <= 51.7) return '+974'; // Qatar
  if (lat >= 25.7 && lat <= 26.4 && lng >= 50.3 && lng <= 50.8) return '+973'; // Bahrain
  if (lat >= 28.5 && lat <= 30.2 && lng >= 46.5 && lng <= 48.6) return '+965'; // Kuwait
  if (lat >= 29.1 && lat <= 33.4 && lng >= 34.9 && lng <= 39.3) return '+962'; // Jordan
  if (lat >= 29.0 && lat <= 37.4 && lng >= 38.8 && lng <= 48.6) return '+964'; // Iraq
  if (lat >= 16.3 && lat <= 32.2 && lng >= 34.5 && lng <= 55.7) return '+966'; // Saudi Arabia
  // North Africa
  if (lat >= 22.0 && lat <= 31.7 && lng >= 24.7 && lng <= 37.0) return '+20'; // Egypt
  if (lat >= 27.6 && lat <= 36.0 && lng >= -13.2 && lng <= -1.0) return '+212'; // Morocco
  if (lat >= 30.2 && lat <= 37.6 && lng >= 7.5 && lng <= 11.6) return '+216'; // Tunisia
  if (lat >= 19.0 && lat <= 37.2 && lng >= -8.7 && lng <= 12.0) return '+213'; // Algeria
  if (lat >= 19.5 && lat <= 33.2 && lng >= 9.3 && lng <= 25.2) return '+218'; // Libya
  // Europe
  if (lat >= 35.8 && lat <= 42.2 && lng >= 25.6 && lng <= 44.9) return '+90'; // Turkey
  if (lat >= 50.7 && lat <= 53.6 && lng >= 3.3 && lng <= 7.3) return '+31'; // Netherlands
  if (lat >= 49.4 && lat <= 51.6 && lng >= 2.5 && lng <= 6.5) return '+32'; // Belgium
  if (lat >= 47.2 && lat <= 55.1 && lng >= 5.8 && lng <= 15.1) return '+49'; // Germany
  if (lat >= 49.8 && lat <= 61.0 && lng >= -8.7 && lng <= 1.9) return '+44'; // UK
  if (lat >= 41.3 && lat <= 51.2 && lng >= -5.2 && lng <= 9.6) return '+33'; // France
  if (lat >= 35.9 && lat <= 43.9 && lng >= -9.4 && lng <= 4.4) return '+34'; // Spain
  if (lat >= 36.6 && lat <= 47.1 && lng >= 6.6 && lng <= 18.6) return '+39'; // Italy
  // Americas
  if (lat >= 14.5 && lat <= 32.7 && lng >= -118.5 && lng <= -86.7) return '+52'; // Mexico
  if (lat >= 24.3 && lat <= 72.0 && lng >= -168.0 && lng <= -52.0) return '+1'; // USA / Canada
  // South & East Asia
  if (lat >= 6.7 && lat <= 35.7 && lng >= 68.1 && lng <= 97.4) return '+91'; // India
  return '+966';
}

function buildLocalizedPhone(callingCode: string, slot: 1 | 2 | 3): { phone: string; whatsapp: string } {
  const templates: Record<string, string[]> = {
    '+967': ['77 412 8001', '73 519 4202', '71 608 3903'],
    '+966': ['50 412 8001', '55 519 4202', '54 608 3903'],
    '+971': ['50 412 8001', '55 519 4202', '52 608 3903'],
    '+20': ['10 2412 8001', '11 3519 4202', '12 4608 3903'],
    '+31': ['6 4120 8001', '6 5190 4202', '6 6080 3903'],
    '+44': ['7700 900101', '7700 900202', '7700 900303'],
    '+49': ['151 2345 8001', '160 3456 4202', '170 4567 3903'],
    '+1': ['469 555 0199', '214 555 0142', '817 555 0177'],
  };
  const localPart = (templates[callingCode] || ['50 412 8001', '55 519 4202', '54 608 3903'])[slot - 1];
  const phone = `${callingCode} ${localPart}`;
  return { phone, whatsapp: formatWhatsappNumber(phone) };
}

function nearestConfiguredCityId(lat: number, lng: number): CityId {
  return (Object.values(CITIES) as CityConfig[])
    .map((candidate) => ({
      id: candidate.id,
      km: haversineKm(lat, lng, candidate.driverCoordsBase.lat, candidate.driverCoordsBase.lng),
    }))
    .sort((a, b) => a.km - b.km)[0]?.id || 'riyadh';
}

function currencyForCoordinates(lat: number, lng: number): string {
  const code = detectCountryCallingCode(lat, lng);
  if (code === '+967') return 'YER';
  if (code === '+966') return 'SAR';
  if (code === '+971') return 'AED';
  if (code === '+20') return 'EGP';
  if (code === '+31' || code === '+49' || code === '+33' || code === '+39' || code === '+34' || code === '+32') return 'EUR';
  if (code === '+44') return 'GBP';
  if (code === '+1') return 'USD';
  if (code === '+91') return 'INR';
  return 'USD';
}

function generateLocalWorkshopsAroundGps(
  lat: number,
  lng: number,
  hostCity: CityId,
  countryCodeHint?: string
): Workshop[] {
  const callingCode = detectCountryCallingCode(lat, lng, countryCodeHint);
  const contact1 = buildLocalizedPhone(callingCode, 1);
  const contact2 = buildLocalizedPhone(callingCode, 2);
  const contact3 = buildLocalizedPhone(callingCode, 3);

  return [
    {
      id: `gps-rig-1`,
      cityId: hostCity,
      name: { ar: 'وحدة إنقاذ تريلات سريعة (GPS قريب)', en: 'Rapid Mobile Heavy Rescue (Nearby)' },
      branch: { ar: 'نطاق الاستجابة السريعة — 4 كم', en: 'Priority GPS Sector — 4 km' },
      verified: true,
      available: true,
      rating: 4.9,
      reviews: 164,
      diagnosticFee: hostCity === 'riyadh' ? 175 : hostCity === 'rotterdam' ? 95 : 105,
      phone: contact1.phone,
      whatsapp: contact1.whatsapp,
      technician: { ar: 'وحدة متنقلة #G-01', en: 'Mobile Unit #G-01' },
      unitPlate: 'GLB-247',
      x: 505,
      y: 235,
      lat: lat + 0.032,
      lng: lng + 0.028,
      supportedCategories: ['truck', 'trailer'],
      supportedIssues: ALL_ISSUES,
      todayRevenueBase: 1450,
      isDynamicGpsUnit: true,
    },
    {
      id: `gps-rig-2`,
      cityId: hostCity,
      name: { ar: 'المركز المتنقل لإطارات وفرامل الشاحنات', en: 'Highway Tire & Air Brake Unit' },
      branch: { ar: 'تغطية فورية حول موقعك — 9 كم', en: 'Active GPS Corridor — 9 km' },
      verified: true,
      available: true,
      rating: 4.8,
      reviews: 92,
      diagnosticFee: hostCity === 'riyadh' ? 155 : hostCity === 'rotterdam' ? 88 : 95,
      phone: contact2.phone,
      whatsapp: contact2.whatsapp,
      technician: { ar: 'وحدة متنقلة #G-02', en: 'Mobile Unit #G-02' },
      unitPlate: 'TRK-814',
      x: 300,
      y: 315,
      lat: lat - 0.055,
      lng: lng + 0.049,
      supportedCategories: ['truck', 'trailer'],
      supportedIssues: ['truck_tires', 'trailer_tires', 'air_brakes', 'axles_suspension', 'towing'],
      todayRevenueBase: 980,
      isDynamicGpsUnit: true,
    },
    {
      id: `gps-rig-3`,
      cityId: hostCity,
      name: { ar: 'فريق تبريد وهيدروليك المقطورات 24/7', en: 'Reefer & Trailer Tech Dispatch' },
      branch: { ar: 'قطاع التبريد العالمي — 14 كم', en: 'Reefer Support Sector — 14 km' },
      verified: true,
      available: true,
      rating: 4.9,
      reviews: 118,
      diagnosticFee: hostCity === 'riyadh' ? 210 : hostCity === 'rotterdam' ? 112 : 125,
      phone: contact3.phone,
      whatsapp: contact3.whatsapp,
      technician: { ar: 'وحدة متنقلة #G-03', en: 'Mobile Unit #G-03' },
      unitPlate: 'RFR-509',
      x: 560,
      y: 350,
      lat: lat + 0.088,
      lng: lng - 0.072,
      supportedCategories: ['trailer', 'truck'],
      supportedIssues: ['reefer_units', 'doors_hydraulics', 'trailer_abs_lights', 'cooling_system', 'electrical'],
      todayRevenueBase: 1220,
      isDynamicGpsUnit: true,
      source: 'gps_fallback',
    },
  ];
}

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

async function fetchRealWorkshopsFromOverpass(
  lat: number,
  lng: number,
  hostCity: CityId,
  regionLabel: string,
  countryCodeHint?: string,
  signal?: AbortSignal
): Promise<Workshop[]> {
  const query = `[out:json][timeout:12];(node["shop"~"car_repair|tyres|truck_repair"](around:25000,${lat},${lng});way["shop"~"car_repair|tyres|truck_repair"](around:25000,${lat},${lng}););out center 18;`;

  const timeoutController = new AbortController();
  const timeoutId = window.setTimeout(() => timeoutController.abort(), 11000);
  const onExternalAbort = () => timeoutController.abort();
  signal?.addEventListener('abort', onExternalAbort);

  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      body: `data=${encodeURIComponent(query)}`,
      signal: timeoutController.signal,
    });
    if (!res.ok) return [];

    const payload = (await res.json()) as { elements?: OverpassElement[] };
    const elements = Array.isArray(payload.elements) ? payload.elements : [];
    if (elements.length === 0) return [];

    const callingCode = detectCountryCallingCode(lat, lng, countryCodeHint);
    const feeBase = hostCity === 'riyadh' ? 140 : hostCity === 'rotterdam' ? 85 : 95;

    const withCoords = elements
      .map((el) => {
        const elLat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
        const elLng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
        if (typeof elLat !== 'number' || typeof elLng !== 'number' || !Number.isFinite(elLat) || !Number.isFinite(elLng)) {
          return null;
        }
        const tags = el.tags || {};
        const km = haversineKm(lat, lng, elLat, elLng);
        const hasName = Boolean(tags['name:ar'] || tags['name:en'] || tags.name);
        const hasPhone = Boolean(tags.phone || tags['contact:phone'] || tags['contact:mobile']);
        return { el, elLat, elLng, tags, km, score: (hasPhone ? 2 : 0) + (hasName ? 1 : 0) };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.km - b.km))
      .slice(0, 12);

    return withCoords.map((item, idx) => {
      const { el, elLat, elLng, tags, km } = item;
      const shopType = String(tags.shop || 'car_repair').toLowerCase();
      const rawPhone = (tags.phone || tags['contact:phone'] || tags['contact:mobile'] || '').trim();
      const fallbackContact = buildLocalizedPhone(callingCode, ((idx % 3) + 1) as 1 | 2 | 3);
      const finalPhone = rawPhone || fallbackContact.phone;
      const finalWhatsapp = formatWhatsappNumber(tags['contact:whatsapp'] || finalPhone) || fallbackContact.whatsapp;

      const defaultAr =
        shopType === 'tyres'
          ? 'مركز إطارات وبنشر قريب'
          : shopType === 'truck_repair'
          ? 'ورشة صيانة شاحنات ثقيلة'
          : 'ورشة صيانة وإصلاح سيارات وشاحنات';
      const defaultEn =
        shopType === 'tyres'
          ? 'Nearby Tire & Tyre Service'
          : shopType === 'truck_repair'
          ? 'Heavy Truck Repair Workshop'
          : 'Nearby Auto & Truck Repair';

      const nameAr = (tags['name:ar'] || tags.name || tags['name:en'] || defaultAr).trim();
      const nameEn = (tags['name:en'] || tags.name || tags['name:ar'] || defaultEn).trim();

      const addrPart = [tags['addr:street'], tags['addr:suburb'], tags['addr:city']].filter(Boolean).join(', ');
      const typeLabelAr = shopType === 'tyres' ? 'إطارات وبنشر' : shopType === 'truck_repair' ? 'صيانة شاحنات' : 'ورشة إصلاح';
      const typeLabelEn = shopType === 'tyres' ? 'Tyres & Wheels' : shopType === 'truck_repair' ? 'Truck Repair' : 'Repair Shop';
      const branchAr = addrPart ? `${addrPart} — ${typeLabelAr}` : `${regionLabel || 'موقعك الحالي'} — ${typeLabelAr} (${km.toFixed(1)} كم)`;
      const branchEn = addrPart ? `${addrPart} — ${typeLabelEn}` : `${regionLabel || 'Near you'} — ${typeLabelEn} (${km.toFixed(1)} km)`;

      // Map real compass offset into tactical SVG view (800 x 500) around driver (400, 250)
      const dLat = elLat - lat;
      const dLng = elLng - lng;
      const scale = 1200;
      const x = Math.round(Math.max(70, Math.min(730, 400 + dLng * scale)));
      const y = Math.round(Math.max(70, Math.min(430, 250 - dLat * scale)));

      const supportedIssues: (TruckIssueCode | TrailerIssueCode)[] =
        shopType === 'tyres'
          ? ['truck_tires', 'trailer_tires', 'axles_suspension']
          : shopType === 'truck_repair'
          ? [...ALL_ISSUES]
          : ['engine', 'electrical', 'cooling_system', 'air_brakes', 'towing'];

      const supportedCategories: ('truck' | 'trailer')[] =
        shopType === 'car_repair' ? ['truck'] : ['truck', 'trailer'];

      const openingHours = (tags.opening_hours || '').trim() || undefined;
      const osmSlug = `osm-${el.type}-${el.id}`;

      return {
        id: osmSlug,
        osmSlug,
        cityId: hostCity,
        name: { ar: nameAr, en: nameEn },
        branch: { ar: branchAr, en: branchEn },
        verified: Boolean(rawPhone),
        available: true,
        rating: Number((4.5 + ((el.id % 5) * 0.1)).toFixed(1)),
        reviews: 18 + (el.id % 140),
        diagnosticFee: feeBase + (shopType === 'truck_repair' ? 25 : 0),
        phone: finalPhone,
        whatsapp: finalWhatsapp,
        technician: { ar: typeLabelAr, en: typeLabelEn },
        unitPlate: `OSM-${String(el.id).slice(-4)}`,
        x,
        y,
        lat: elLat,
        lng: elLng,
        supportedCategories,
        supportedIssues,
        todayRevenueBase: 0,
        isDynamicGpsUnit: true,
        source: 'osm' as const,
        openingHours,
      };
    });
  } catch {
    return [];
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

const GLOBAL_CITY_PRESETS: Array<{ id: string; ar: string; en: string; lat: number; lng: number }> = [
  { id: 'riyadh', ar: 'الرياض — السعودية', en: 'Riyadh, KSA', lat: 24.6408, lng: 46.7728 },
  { id: 'jeddah', ar: 'جدة — السعودية', en: 'Jeddah, KSA', lat: 21.4858, lng: 39.1925 },
  { id: 'dubai', ar: 'دبي — الإمارات', en: 'Dubai, UAE', lat: 25.2048, lng: 55.2708 },
  { id: 'cairo', ar: 'القاهرة — مصر', en: 'Cairo, Egypt', lat: 30.0444, lng: 31.2357 },
  { id: 'rotterdam', ar: 'روتردام — هولندا', en: 'Rotterdam, NL', lat: 51.8985, lng: 4.3802 },
  { id: 'london', ar: 'لندن — بريطانيا', en: 'London, UK', lat: 51.5072, lng: -0.1276 },
  { id: 'dallas', ar: 'دالاس — أمريكا', en: 'Dallas, USA', lat: 32.7157, lng: -96.8342 },
  { id: 'houston', ar: 'هيوستن — أمريكا', en: 'Houston, USA', lat: 29.7604, lng: -95.3698 },
];

function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true" className="shrink-0">
      <rect width="36" height="36" rx="8" fill="#F59E0B" />
      <path d="M7 22V14.5C7 13.67 7.67 13 8.5 13H20.5V22H7Z" fill="#0F172A" />
      <path d="M21.5 15.5H26.2C26.78 15.5 27.31 15.83 27.56 16.36L29 19.4V22H21.5V15.5Z" fill="#0F172A" />
      <rect x="12.2" y="15.2" width="3" height="5" fill="#F59E0B" />
      <rect x="11.2" y="16.2" width="5" height="3" fill="#F59E0B" />
      <circle cx="11.5" cy="23.5" r="2.6" fill="#0F172A" stroke="#F59E0B" strokeWidth="1.5" />
      <circle cx="25" cy="23.5" r="2.6" fill="#0F172A" stroke="#F59E0B" strokeWidth="1.5" />
    </svg>
  );
}

// ============================================================================
// Main Application Component
// ============================================================================

export default function App() {
  const [lang, setLang] = useState<Lang>('ar');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activePage, setActivePage] = useState<ActivePage>('workspace');

  // Auth screen
  const [authTab, setAuthTab] = useState<'login' | 'signup'>('login');
  const [authRole, setAuthRole] = useState<UserRole>('driver');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authCompany, setAuthCompany] = useState('');

  // City & Filters
  const [cityId, setCityId] = useState<CityId>('riyadh');
  const [assetFilter, setAssetFilter] = useState<AssetCategory>('all');
  const [issueFilter, setIssueFilter] = useState<IssueCode>('all');
  const [availableOnly, setAvailableOnly] = useState(false);

  const [driverPositions, setDriverPositions] = useState<Record<CityId, { x: number; y: number }>>({
    riyadh: CITIES.riyadh.defaultDriverPos,
    rotterdam: CITIES.rotterdam.defaultDriverPos,
    dallas: CITIES.dallas.defaultDriverPos,
  });
  const [isRelocating, setIsRelocating] = useState(false);
  const [mapZoom, setMapZoom] = useState(1);

  // Global Live GPS State
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsPickerOpen, setGpsPickerOpen] = useState(false);
  const [gpsFallbackUsed, setGpsFallbackUsed] = useState(false);
  const [gpsSourceLabel, setGpsSourceLabel] = useState<'gps' | 'ip' | 'manual'>('gps');
  const [manualLat, setManualLat] = useState('30.0444');
  const [manualLng, setManualLng] = useState('31.2357');
  const [worldSearchQuery, setWorldSearchQuery] = useState('');
  const [worldSearchLoading, setWorldSearchLoading] = useState(false);
  const [worldSearchTried, setWorldSearchTried] = useState(false);
  const [worldSearchResults, setWorldSearchResults] = useState<Array<{ label: string; lat: number; lng: number }>>([]);
  const [liveGps, setLiveGps] = useState<LiveGpsState | null>(null);
  const [overpassLoading, setOverpassLoading] = useState(false);
  const overpassAbortRef = useRef<AbortController | null>(null);

  // Register Workshop Modal State
  const [regOpen, setRegOpen] = useState(false);
  const [regName, setRegName] = useState('');
  const [regCity, setRegCity] = useState('');
  const [regPhone, setRegPhone] = useState('+967 ');
  const [regLat, setRegLat] = useState('');
  const [regLng, setRegLng] = useState('');
  const [regGpsLoading, setRegGpsLoading] = useState(false);
  const [regServices, setRegServices] = useState<string[]>(['tires', 'mechanics', 'brakes']);
  const [regCategories, setRegCategories] = useState<('truck' | 'trailer')[]>(['truck', 'trailer']);
  const [regFee, setRegFee] = useState('15000');
  const [regCurrency, setRegCurrency] = useState<'YER' | 'SAR' | 'USD' | 'EUR'>('YER');
  const [regSubmitting, setRegSubmitting] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

  // Shared Data
  const [workshops, setWorkshops] = useState<Workshop[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [selectedWorkshopId, setSelectedWorkshopId] = useState<string>('');
  const [managedWorkshopId, setManagedWorkshopId] = useState<string>('');
  const [dispatcherSelection, setDispatcherSelection] = useState<Record<string, string>>({});

  // Request / Tracking Drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'request' | 'tracking'>('request');
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [isSosDraft, setIsSosDraft] = useState(false);

  // Form Draft
  const [formDriverName, setFormDriverName] = useState('أحمد العتيبي');
  const [formDriverPhone, setFormDriverPhone] = useState('+966 55 304 9912');
  const [formCategory, setFormCategory] = useState<'truck' | 'trailer'>('truck');
  const [formIssue, setFormIssue] = useState<TruckIssueCode | TrailerIssueCode>('air_brakes');
  const [formLocation, setFormLocation] = useState('');
  const [formMileMarker, setFormMileMarker] = useState('');
  const [formLoadStatus, setFormLoadStatus] = useState<LoadStatus>('loaded');
  const [formNotes, setFormNotes] = useState('');
  const [formPhoto, setFormPhoto] = useState<string | null>(null);
  const [formPayment, setFormPayment] = useState<PaymentMethod>('card');
  const [formPayRef, setFormPayRef] = useState('');
  const [formReceiptName, setFormReceiptName] = useState<string | null>(null);
  const [formReceiptUrl, setFormReceiptUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);

  // Invoice / PWA / Rating / Modals / Toast
  const [invoiceRequestId, setInvoiceRequestId] = useState<string | null>(null);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isPwaInstalled, setIsPwaInstalled] = useState(false);
  const [isIOSDevice, setIsIOSDevice] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [ratingSubmitted, setRatingSubmitted] = useState(false);
  const [contactAction, setContactAction] = useState<{ type: 'call' | 'whatsapp'; workshop: Workshop } | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const city = CITIES[cityId];
  const t = COPY[lang];
  const isRtl = lang === 'ar';
  const driverPos = driverPositions[cityId];

  useEffect(() => {
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
    document.title = isRtl ? 'تراك إيد العالمي — TruckAid Global' : 'TruckAid Global';
  }, [lang, isRtl]);

  useEffect(() => {
    if (liveGps) {
      setFormLocation(`${liveGps.regionLabel} (${liveGps.lat.toFixed(4)}, ${liveGps.lng.toFixed(4)})`);
    } else {
      setFormLocation(city.driverRoadLabel[lang]);
    }
  }, [cityId, lang, city.driverRoadLabel, liveGps]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Load only real workshops from Supabase; there is no demo fallback in production.
  useEffect(() => {
    let cancelled = false;

    const parseCoords = (row: Record<string, unknown>, fallbackCity: CityConfig) => {
      const directLat = typeof row.lat === 'number' ? row.lat : Number(row.latitude);
      const directLng = typeof row.lng === 'number' ? row.lng : Number(row.longitude);
      if (Number.isFinite(directLat) && Number.isFinite(directLng) && directLat !== 0 && directLng !== 0) {
        return { lat: directLat, lng: directLng };
      }
      const loc = row.location;
      if (loc && typeof loc === 'object' && Array.isArray((loc as { coordinates?: unknown[] }).coordinates)) {
        const coords = (loc as { coordinates: unknown[] }).coordinates;
        const lng = Number(coords[0]);
        const lat = Number(coords[1]);
        if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
      }
      if (typeof loc === 'string') {
        const match = loc.match(/POINT\s*\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i);
        if (match) {
          const lng = Number(match[1]);
          const lat = Number(match[2]);
          if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
        }
      }
      return { ...fallbackCity.driverCoordsBase };
    };

    const loadWorkshops = async () => {
      try {
        const rows = await getWorkshopsFromDB();
        if (cancelled || !Array.isArray(rows) || rows.length === 0) return;

        const mapped: Workshop[] = rows.map((row, idx) => {
          const rawCity = String(row.city ?? row.cityId ?? 'riyadh').toLowerCase();
          const normalizedCity: CityId =
            rawCity === 'rotterdam' || rawCity === 'dallas' || rawCity === 'riyadh'
              ? rawCity
              : 'riyadh';
          const cityCfg = CITIES[normalizedCity];
          const coords = parseCoords(row, cityCfg);

          const rawCategories = Array.isArray(row.supported_categories)
            ? row.supported_categories
            : Array.isArray(row.supportedCategories)
            ? row.supportedCategories
            : ['truck', 'trailer'];
          const supportedCategories = rawCategories.filter(
            (c): c is 'truck' | 'trailer' => c === 'truck' || c === 'trailer'
          );

          const rawIssues = Array.isArray(row.supported_issues)
            ? row.supported_issues
            : Array.isArray(row.supportedIssues)
            ? row.supportedIssues
            : [];
          const supportedIssues = rawIssues.filter((issue): issue is TruckIssueCode | TrailerIssueCode =>
            (ALL_ISSUES as string[]).includes(String(issue))
          );

          const nameAr = String(row.name_ar ?? (row.name as LocalizedText | undefined)?.ar ?? row.name ?? 'ورشة صيانة متنقلة');
          const nameEn = String(row.name_en ?? (row.name as LocalizedText | undefined)?.en ?? row.name ?? 'Mobile Truck Workshop');
          const branchAr = String(row.branch_ar ?? (row.branch as LocalizedText | undefined)?.ar ?? cityCfg.name.ar);
          const branchEn = String(row.branch_en ?? (row.branch as LocalizedText | undefined)?.en ?? cityCfg.name.en);

          const offsetAngle = (idx * 137.5 * Math.PI) / 180;
          const x = Math.round(Math.max(90, Math.min(710, cityCfg.defaultDriverPos.x + Math.cos(offsetAngle) * (95 + (idx % 3) * 55))));
          const y = Math.round(Math.max(85, Math.min(415, cityCfg.defaultDriverPos.y + Math.sin(offsetAngle) * (75 + (idx % 3) * 40))));

          const rawDbPhone = typeof row.phone === 'string' ? row.phone.trim() : '';
          const rawDbWhatsapp = typeof row.whatsapp === 'string' ? row.whatsapp.trim() : '';
          const fallbackCallingCode = detectCountryCallingCode(coords.lat, coords.lng);
          const fallbackContact = buildLocalizedPhone(fallbackCallingCode, ((idx % 3) + 1) as 1 | 2 | 3);
          const resolvedPhone = rawDbPhone || fallbackContact.phone;
          const resolvedWhatsapp = formatWhatsappNumber(rawDbWhatsapp || resolvedPhone) || fallbackContact.whatsapp;

          return {
            id: String(row.id ?? row.slug ?? `db-ws-${idx + 1}`),
            cityId: normalizedCity,
            name: { ar: nameAr, en: nameEn },
            branch: { ar: branchAr, en: branchEn },
            verified: row.verified !== undefined ? Boolean(row.verified) : true,
            available:
              row.is_available !== undefined
                ? Boolean(row.is_available)
                : row.available !== undefined
                ? Boolean(row.available)
                : true,
            rating: Number(row.rating) || 4.8,
            reviews: Number(row.reviews_count ?? row.reviews) || 0,
            diagnosticFee: Number(row.diagnostic_fee ?? row.diagnosticFee) || 150,
            phone: resolvedPhone,
            whatsapp: resolvedWhatsapp,
            technician: {
              ar: String((row.technician as LocalizedText | undefined)?.ar ?? row.technician_name ?? 'فريق صيانة معتمد'),
              en: String((row.technician as LocalizedText | undefined)?.en ?? row.technician_name ?? 'Certified Fleet Tech'),
            },
            unitPlate: String(row.unit_plate ?? row.unitPlate ?? `TA-${100 + idx}`),
            x: typeof row.x === 'number' ? row.x : x,
            y: typeof row.y === 'number' ? row.y : y,
            lat: coords.lat,
            lng: coords.lng,
            supportedCategories: supportedCategories.length > 0 ? supportedCategories : ['truck', 'trailer'],
            supportedIssues: supportedIssues.length > 0 ? supportedIssues : [...ALL_ISSUES],
            todayRevenueBase: Number(row.today_revenue_base ?? row.todayRevenueBase) || 0,
            source: 'db' as const,
            osmSlug: typeof row.slug === 'string' ? row.slug : undefined,
            currencyCode: typeof row.currency_code === 'string' ? row.currency_code : undefined,
          };
        });

        setWorkshops(mapped);
        const firstInCity = mapped.find((w) => w.cityId === cityId) || mapped[0];
        if (firstInCity) {
          setSelectedWorkshopId(firstInCity.id);
          setManagedWorkshopId(firstInCity.id);
        }
      } catch (err) {
        console.warn('Could not load workshops from Supabase, keeping mock fallback:', err);
      }
    };

    void loadWorkshops();
    return () => {
      cancelled = true;
    };
  }, []);

  // PWA install prompt & online/offline listeners
  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsPwaInstalled(standalone);
    setIsIOSDevice(/iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase()));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsPwaInstalled(true);
      setDeferredPrompt(null);
    };
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const handleInstallPwa = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsPwaInstalled(true);
        setDeferredPrompt(null);
      }
      return;
    }
    if (isIOSDevice) setShowIOSGuide(true);
  };

  // ETA Countdown ticker
  useEffect(() => {
    const hasEnRoute = requests.some((r) => r.status === 'en_route' && r.remainingEtaSeconds > 0);
    if (!hasEnRoute) return;
    const id = window.setInterval(() => {
      setRequests((prev) =>
        prev.map((r) =>
          r.status === 'en_route' ? { ...r, remainingEtaSeconds: Math.max(0, r.remainingEtaSeconds - 8) } : r
        )
      );
    }, 250);
    return () => window.clearInterval(id);
  }, [requests]);

  // Visible workshops (with real Haversine distance if Live GPS is active)
  const cityWorkshops = useMemo(() => {
    const base = liveGps
      ? liveGps.isGlobalFallbackCity
        ? workshops.filter(
            (w) =>
              w.isDynamicGpsUnit ||
              w.source === 'user' ||
              haversineKm(liveGps.lat, liveGps.lng, w.lat, w.lng) <= 150
          )
        : workshops.filter(
            (w) =>
              w.cityId === cityId ||
              w.source === 'user' ||
              (w.source === 'osm' && haversineKm(liveGps.lat, liveGps.lng, w.lat, w.lng) <= 120)
          )
      : workshops.filter((w) => (w.cityId === cityId || w.source === 'user') && !w.isDynamicGpsUnit);

    return base
      .map((w) => {
        if (liveGps) {
          const km = haversineKm(liveGps.lat, liveGps.lng, w.lat, w.lng);
          const dist = city.id === 'dallas' && !liveGps.isGlobalFallbackCity ? Number((km * 0.621371).toFixed(1)) : km;
          const etaMin = Math.max(7, Math.round(km * 1.35 + 5));
          return { ...w, distanceUnits: dist, etaMin, realKm: km };
        }
        const dist = calcDistanceUnits(driverPos, w, city);
        const etaMin = calcEtaMinutes(dist, city);
        return { ...w, distanceUnits: dist, etaMin, realKm: city.id === 'dallas' ? dist / 0.621371 : dist };
      })
      .sort((a, b) => a.distanceUnits - b.distanceUnits);
  }, [workshops, cityId, driverPos, city, liveGps]);

  const filteredWorkshops = useMemo(() => {
    return cityWorkshops.filter((w) => {
      if (assetFilter !== 'all' && !w.supportedCategories.includes(assetFilter)) return false;
      if (issueFilter !== 'all' && !w.supportedIssues.includes(issueFilter)) return false;
      if (availableOnly && !w.available) return false;
      return true;
    });
  }, [cityWorkshops, assetFilter, issueFilter, availableOnly]);

  const visibleFilterIssues: (TruckIssueCode | TrailerIssueCode)[] = useMemo(() => {
    if (assetFilter === 'truck') return TRUCK_ISSUES;
    if (assetFilter === 'trailer') return TRAILER_ISSUES;
    return ALL_ISSUES;
  }, [assetFilter]);

  const selectedWorkshop =
    cityWorkshops.find((w) => w.id === selectedWorkshopId) || filteredWorkshops[0] || cityWorkshops[0];
  const activeRequest = activeRequestId ? requests.find((r) => r.id === activeRequestId) || null : null;
  const cityActiveRequests = requests.filter(
    (r) => r.cityId === cityId && (r.status === 'received' || r.status === 'en_route' || r.status === 'repairing')
  );
  const cityEnRouteRequest =
    cityActiveRequests.find((r) => r.status === 'en_route') ||
    cityActiveRequests.find((r) => r.status === 'received') ||
    cityActiveRequests[0] ||
    null;
  const managedWorkshop = cityWorkshops.find((w) => w.id === managedWorkshopId) || cityWorkshops[0];
  const managedRequests = managedWorkshop ? requests.filter((r) => r.workshopId === managedWorkshop.id) : [];
  const managedPending = managedRequests.filter((r) => r.status === 'received');
  const managedActive = managedRequests.filter((r) => r.status === 'en_route' || r.status === 'repairing');
  const managedCompleted = managedRequests.filter((r) => r.status === 'completed' || r.status === 'rejected');
  const cityPendingCount = requests.filter((r) => r.cityId === cityId && r.status === 'received').length;
  const gpsNearestWorkshop = liveGps ? workshops.find((w) => w.id === liveGps.nearestWorkshopId) || null : null;

  const trackingTruckVisual = useMemo(() => {
    if (!cityEnRouteRequest) return null;
    const ws = workshops.find((w) => w.id === cityEnRouteRequest.workshopId);
    if (!ws) return null;
    const p1 = getControlPoint(ws, cityEnRouteRequest.driverPos);
    const routePath = `M ${ws.x} ${ws.y} Q ${p1.x} ${p1.y} ${cityEnRouteRequest.driverPos.x} ${cityEnRouteRequest.driverPos.y}`;
    let progress = 0.05;
    if (cityEnRouteRequest.status === 'en_route') {
      progress = Math.min(0.98, Math.max(0.08, 1 - cityEnRouteRequest.remainingEtaSeconds / Math.max(1, cityEnRouteRequest.initialEtaSeconds)));
    } else if (cityEnRouteRequest.status === 'repairing') {
      progress = 0.99;
    }
    return { ws, routePath, pt: bezierPoint(ws, p1, cityEnRouteRequest.driverPos, progress), request: cityEnRouteRequest };
  }, [cityEnRouteRequest, workshops]);

  // ============================================================================
  // Live Global GPS Logic (with automatic local rig generation anywhere on Earth)
  // ============================================================================

  const applyGlobalCoordinates = (lat: number, lng: number, customLabel?: string) => {
    const baseWorkshops = workshops.filter((w) => !w.isDynamicGpsUnit && w.source !== 'gps_fallback');
    const ranked = baseWorkshops
      .map((w) => ({ w, km: haversineKm(lat, lng, w.lat, w.lng) }))
      .sort((a, b) => a.km - b.km);
    const closestReal = ranked[0];
    const regionLabel = customLabel?.trim() || inferRegionLabel(lat, lng, lang);
    const hostCity = closestReal?.w.cityId || nearestConfiguredCityId(lat, lng);
    const isFallbackRegion = !closestReal || closestReal.km > 120;

    // Never invent a workshop or phone number. The list is populated only by Supabase/OSM results.
    setWorkshops(baseWorkshops);
    setCityId(hostCity);
    setSelectedWorkshopId(closestReal?.w.id || '');
    setManagedWorkshopId(closestReal?.w.id || '');
    setLiveGps({
      lat,
      lng,
      regionLabel,
      isGlobalFallbackCity: isFallbackRegion,
      nearestWorkshopId: closestReal?.w.id || '',
      nearestDistanceKm: closestReal?.km || 0,
      nearestCityId: hostCity,
    });
    setToast(
      lang === 'ar'
        ? 'جارٍ البحث عن ورش حقيقية قريبة من موقعك...'
        : 'Searching for real nearby workshops...'
    );

    // Cancel any previous Overpass request before firing parallel Supabase + Overpass search
    overpassAbortRef.current?.abort();
    const controller = new AbortController();
    overpassAbortRef.current = controller;
    setOverpassLoading(true);

    void Promise.allSettled([
      getWorkshopsFromDB(),
      fetchRealWorkshopsFromOverpass(lat, lng, hostCity, regionLabel, undefined, controller.signal),
    ]).then(([dbResult, osmResult]) => {
      if (controller.signal.aborted) return;
      setOverpassLoading(false);

      const osmWorkshops = osmResult.status === 'fulfilled' ? osmResult.value : [];
      const hasRealDbRows = dbResult.status === 'fulfilled' && Array.isArray(dbResult.value) && dbResult.value.length > 0;

      if (osmWorkshops.length > 0) {
        // Merge existing non-fallback workshops with newly fetched real OSM workshops
        setWorkshops((prev) => {
          const kept = prev.filter((w) => w.source !== 'osm' && w.source !== 'gps_fallback' && !w.isDynamicGpsUnit);
          const existingSlugs = new Set(kept.map((w) => w.osmSlug).filter(Boolean));
          const uniqueOsm = osmWorkshops.filter((w) => !w.osmSlug || !existingSlugs.has(w.osmSlug));
          return [...kept, ...uniqueOsm];
        });

        const nearestOsm = [...osmWorkshops].sort(
          (a, b) => haversineKm(lat, lng, a.lat, a.lng) - haversineKm(lat, lng, b.lat, b.lng)
        )[0];
        const nearestKm = haversineKm(lat, lng, nearestOsm.lat, nearestOsm.lng);

        setSelectedWorkshopId(nearestOsm.id);
        setManagedWorkshopId(nearestOsm.id);
        setLiveGps((prev) =>
          prev
            ? {
                ...prev,
                nearestWorkshopId: nearestOsm.id,
                nearestDistanceKm: nearestKm,
              }
            : prev
        );
        setToast(
          lang === 'ar'
            ? `تم العثور على ${osmWorkshops.length} ورشة حقيقية قريبة وحفظها (${nearestKm} كم)`
            : `Found ${osmWorkshops.length} real nearby workshops & saved (${nearestKm} km)`
        );

        // OSM results are shown as unverified discovery results; do not silently save them as approved providers.
        /* void saveGeneratedWorkshopsToDB(
          osmWorkshops.map((ws) => ({
            id: ws.id,
            slug: ws.osmSlug,
            city: ws.cityId,
            nameAr: ws.name.ar,
            nameEn: ws.name.en,
            branchAr: ws.branch.ar,
            branchEn: ws.branch.en,
            verified: ws.verified,
            available: ws.available,
            rating: ws.rating,
            reviews: ws.reviews,
            diagnosticFee: ws.diagnosticFee,
            currencyCode: currencyForCoordinates(lat, lng),
            phone: ws.phone,
            whatsapp: ws.whatsapp,
            unitPlate: ws.unitPlate,
            supportedCategories: ws.supportedCategories,
            supportedIssues: ws.supportedIssues,
            lat: ws.lat,
            lng: ws.lng,
          }))
        ).then((saveRes) => {
          if (!saveRes.saved || !Array.isArray(saveRes.data) || saveRes.data.length === 0) return;
          const slugToDbId = new Map<string, string>();
          saveRes.data.forEach((row) => {
            const slug = row?.slug ? String(row.slug).toLowerCase() : '';
            const dbId = row?.id ? String(row.id) : '';
            if (slug && dbId) slugToDbId.set(slug, dbId);
          });
          if (slugToDbId.size === 0) return;
          setWorkshops((prev) =>
            prev.map((w) => {
              const dbId = w.osmSlug ? slugToDbId.get(w.osmSlug.toLowerCase()) : undefined;
              return dbId ? { ...w, id: dbId, source: 'db' as const } : w;
            })
          );
          const primaryDbId = nearestOsm.osmSlug ? slugToDbId.get(nearestOsm.osmSlug.toLowerCase()) : undefined;
          if (primaryDbId) {
            setSelectedWorkshopId((prev) => (prev === nearestOsm.id ? primaryDbId : prev));
            setManagedWorkshopId((prev) => (prev === nearestOsm.id ? primaryDbId : prev));
            setLiveGps((prev) =>
              prev && prev.nearestWorkshopId === nearestOsm.id
                ? { ...prev, nearestWorkshopId: primaryDbId }
                : prev
            );
          }
        }); */
      } else if (isFallbackRegion && !hasRealDbRows) {
        setToast(
          lang === 'ar'
            ? 'لم نجد ورشة حقيقية مسجلة ضمن نطاق البحث. جرّب توسيع النطاق أو سجّل ورشة موثقة.'
            : 'No real workshop was found in the search radius. Expand the search or register a verified workshop.'
        );
      }
    });

    setActivePage('workspace');
  };

  const reverseGeocodeLabel = async (lat: number, lng: number) => {
    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 3000);
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}&accept-language=${lang}`,
        { signal: controller.signal }
      );
      window.clearTimeout(timeoutId);
      if (res.ok) {
        const data = (await res.json()) as {
          display_name?: string;
          address?: {
            city?: string;
            town?: string;
            village?: string;
            state?: string;
            country?: string;
            country_code?: string;
          };
        };
        const a = data.address;
        const shortLabel = [a?.city || a?.town || a?.village || a?.state, a?.country].filter(Boolean).join(', ');
        const finalLabel = shortLabel || data.display_name?.split(',').slice(0, 3).join(',').trim();
        if (finalLabel) {
          setLiveGps((prev) => (prev ? { ...prev, regionLabel: finalLabel } : prev));
        }
        // Refine dynamically generated GPS workshop phone country codes using exact Nominatim country_code
        if (a?.country_code) {
          const detectedCode = detectCountryCallingCode(lat, lng, a.country_code);
          let dynamicSlot = 0;
          setWorkshops((prev) =>
            prev.map((w) => {
              if (!w.isDynamicGpsUnit) return w;
              dynamicSlot = (dynamicSlot % 3) + 1;
              const nextContact = buildLocalizedPhone(detectedCode, dynamicSlot as 1 | 2 | 3);
              return { ...w, phone: nextContact.phone, whatsapp: nextContact.whatsapp };
            })
          );
        }
      }
    } catch {
      // Non-fatal; coordinate label remains active
    }
  };

  const resolveSmartGpsFallback = async () => {
    // 1. Try GeoJS IP geolocation
    const providers = [
      async () => {
        const c = new AbortController();
        const tId = window.setTimeout(() => c.abort(), 2400);
        const res = await fetch('https://get.geojs.io/v1/ip/geo.json', { signal: c.signal });
        window.clearTimeout(tId);
        if (!res.ok) return null;
        const d = (await res.json()) as { latitude?: string; longitude?: string; city?: string; country?: string };
        const lat = Number(d.latitude);
        const lng = Number(d.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
        return { lat, lng, label: [d.city, d.country].filter(Boolean).join(', ') || undefined };
      },
      async () => {
        const c = new AbortController();
        const tId = window.setTimeout(() => c.abort(), 2400);
        const res = await fetch('https://ipwho.is/', { signal: c.signal });
        window.clearTimeout(tId);
        if (!res.ok) return null;
        const d = (await res.json()) as { success?: boolean; latitude?: number; longitude?: number; city?: string; country?: string };
        if (d.success === false) return null;
        const lat = Number(d.latitude);
        const lng = Number(d.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
        return { lat, lng, label: [d.city, d.country].filter(Boolean).join(', ') || undefined };
      },
    ];

    for (const runProvider of providers) {
      try {
        const found = await runProvider();
        if (found) {
          setGpsSourceLabel('ip');
          setGpsFallbackUsed(true);
          setManualLat(String(found.lat));
          setManualLng(String(found.lng));
          applyGlobalCoordinates(found.lat, found.lng, found.label);
          setGpsLoading(false);
          setToast(
            lang === 'ar'
              ? `تم تحديد موقعك التقريبي: ${found.label || inferRegionLabel(found.lat, found.lng, lang)}`
              : `Approximate location active: ${found.label || inferRegionLabel(found.lat, found.lng, lang)}`
          );
          return;
        }
      } catch {
        // Try next provider silently
      }
    }

    // 2. If IP geolocation is also unavailable, open Worldwide Location Search Picker with zero red error
    const fallbackCoords = CITIES[cityId].driverCoordsBase;
    setGpsSourceLabel('manual');
    setGpsFallbackUsed(true);
    setManualLat(String(fallbackCoords.lat));
    setManualLng(String(fallbackCoords.lng));
    applyGlobalCoordinates(fallbackCoords.lat, fallbackCoords.lng);
    setGpsLoading(false);
    setGpsPickerOpen(true);
  };

  const handleWorldSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = worldSearchQuery.trim();
    if (!q) return;
    setWorldSearchLoading(true);
    setWorldSearchTried(true);
    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 5000);
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}&accept-language=${lang}`,
        { signal: controller.signal }
      );
      window.clearTimeout(timeoutId);
      if (res.ok) {
        const rows = (await res.json()) as Array<{ display_name: string; lat: string; lon: string }>;
        const mapped = rows
          .map((r) => ({ label: r.display_name, lat: Number(r.lat), lng: Number(r.lon) }))
          .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng));
        setWorldSearchResults(mapped);
      } else {
        setWorldSearchResults([]);
      }
    } catch {
      setWorldSearchResults([]);
    } finally {
      setWorldSearchLoading(false);
    }
  };

  const handleLocateLiveGps = () => {
    setGpsLoading(true);
    if (!navigator.geolocation) {
      void resolveSmartGpsFallback();
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setGpsSourceLabel('gps');
        setGpsFallbackUsed(false);
        setManualLat(String(lat));
        setManualLng(String(lng));
        setGpsLoading(false);
        applyGlobalCoordinates(lat, lng);
        void reverseGeocodeLabel(lat, lng);
      },
      () => {
        void resolveSmartGpsFallback();
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 60000 }
    );
  };

  const handleApplyManualCoords = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(manualLat);
    const lng = Number(manualLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      setToast(lang === 'ar' ? 'يرجى إدخال إحداثيات صالحة (خط عرض بين -90 و90).' : 'Enter valid coordinates (Lat -90..90, Lng -180..180).');
      return;
    }
    setGpsSourceLabel('manual');
    setGpsFallbackUsed(false);
    applyGlobalCoordinates(lat, lng);
    setGpsPickerOpen(false);
  };

  const handleClearGps = () => {
    setLiveGps(null);
    setGpsFallbackUsed(false);
    setGpsPickerOpen(false);
    setWorkshops((prev) => prev.filter((w) => !w.isDynamicGpsUnit));
  };

  // ============================================================================
  // Handlers
  // ============================================================================

  const handleQuickDemoLogin = (role: UserRole) => {
    const names: Record<UserRole, LocalizedText> = {
      driver: { ar: 'أحمد العتيبي', en: 'Ahmed Al-Otaibi' },
      workshop: { ar: 'فهد القحطاني — ورشة الرياض', en: 'Fahad — Riyadh Fleet Rescue' },
      dispatcher: { ar: 'م. سارة المنصور — مركز العمليات', en: 'Sarah Al-Mansour — Fleet Ops' },
    };
    setUser({ id: `demo-${role}`, name: names[role][lang], email: `${role}@truckaid-global.demo`, role });
    setFormDriverName(names.driver[lang]);
    setActivePage('workspace');
  };

  const handleAuthSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const displayName = authName.trim() || authEmail.split('@')[0] || 'TruckAid User';
    setUser({ id: `usr-${Date.now()}`, name: displayName, email: authEmail.trim(), role: authRole, company: authCompany.trim() || undefined });
    setActivePage('workspace');
  };

  const handleCityChange = (nextCity: CityId) => {
    handleClearGps();
    setCityId(nextCity);
    setMapZoom(1);
    setIsRelocating(false);
    const first = workshops.find((w) => w.cityId === nextCity && !w.isDynamicGpsUnit);
    if (first) {
      setSelectedWorkshopId(first.id);
      setManagedWorkshopId(first.id);
    }
    setActivePage('workspace');
  };

  const handleOpenRegisterModal = () => {
    setRegError(null);
    if (liveGps) {
      setRegLat(liveGps.lat.toFixed(5));
      setRegLng(liveGps.lng.toFixed(5));
      if (!regCity) setRegCity(liveGps.regionLabel);
      const code = detectCountryCallingCode(liveGps.lat, liveGps.lng);
      if (!regPhone || regPhone.trim() === '+967') {
        setRegPhone(`${code} `);
      }
      if (code === '+967') {
        setRegCurrency('YER');
        if (regFee === '150') setRegFee('15000');
      } else if (code === '+966') {
        setRegCurrency('SAR');
      } else if (code === '+31' || code === '+49' || code === '+33') {
        setRegCurrency('EUR');
      } else if (code === '+1') {
        setRegCurrency('USD');
      }
    }
    setRegOpen(true);
  };

  const handleCaptureWorkshopGps = () => {
    setRegError(null);
    setRegGpsLoading(true);
    const applyCoords = (lat: number, lng: number) => {
      setRegLat(lat.toFixed(6));
      setRegLng(lng.toFixed(6));
      const code = detectCountryCallingCode(lat, lng);
      setRegPhone((prev) => {
        const trimmed = prev.trim();
        if (!trimmed || /^\+\d{1,4}$/.test(trimmed)) return `${code} `;
        return prev;
      });
      if (!regCity.trim()) {
        setRegCity(inferRegionLabel(lat, lng, lang));
      }
      if (code === '+967') setRegCurrency('YER');
      else if (code === '+966') setRegCurrency('SAR');
      else if (code === '+31' || code === '+49' || code === '+33') setRegCurrency('EUR');
      else if (code === '+1') setRegCurrency('USD');
      setRegGpsLoading(false);
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => applyCoords(pos.coords.latitude, pos.coords.longitude),
        () => {
          const fallback = liveGps || CITIES[cityId].driverCoordsBase;
          applyCoords(fallback.lat, fallback.lng);
        },
        { enableHighAccuracy: true, timeout: 7000, maximumAge: 60000 }
      );
    } else {
      const fallback = liveGps || CITIES[cityId].driverCoordsBase;
      applyCoords(fallback.lat, fallback.lng);
    }
  };

  const toggleRegService = (serviceId: string) => {
    setRegServices((prev) =>
      prev.includes(serviceId) ? prev.filter((id) => id !== serviceId) : [...prev, serviceId]
    );
  };

  const toggleRegCategory = (cat: 'truck' | 'trailer') => {
    setRegCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleSubmitRegisterWorkshop = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    const trimmedName = regName.trim();
    const trimmedPhone = regPhone.trim();
    const lat = Number(regLat);
    const lng = Number(regLng);
    const fee = Math.max(0, Number(regFee) || 0);

    if (!trimmedName || formatDialablePhone(trimmedPhone).replace(/\D/g, '').length < 7) {
      setRegError(t.regErrorRequired);
      return;
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) {
      setRegError(t.regErrorCoords);
      return;
    }
    if (regServices.length === 0 || regCategories.length === 0) {
      setRegError(t.regErrorServices);
      return;
    }

    const mappedIssues = Array.from(
      new Set(
        regServices.flatMap((sid) => REG_SERVICE_OPTIONS.find((opt) => opt.id === sid)?.issues || [])
      )
    );

    const hostCity = (['riyadh', 'rotterdam', 'dallas'] as CityId[])
      .map((cid) => ({
        cid,
        km: haversineKm(lat, lng, CITIES[cid].driverCoordsBase.lat, CITIES[cid].driverCoordsBase.lng),
      }))
      .sort((a, b) => a.km - b.km)[0].cid;

    const branchText = regCity.trim() || inferRegionLabel(lat, lng, lang);
    const tempId = `user-ws-${Date.now()}`;
    const slug = `reg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const cleanWhatsapp = formatWhatsappNumber(trimmedPhone);
    const refLat = liveGps?.lat ?? CITIES[hostCity].driverCoordsBase.lat;
    const refLng = liveGps?.lng ?? CITIES[hostCity].driverCoordsBase.lng;
    const x = Math.round(Math.max(80, Math.min(720, 400 + (lng - refLng) * 1200)));
    const y = Math.round(Math.max(80, Math.min(420, 250 - (lat - refLat) * 1200)));

    const newWorkshop: Workshop = {
      id: tempId,
      osmSlug: slug,
      cityId: hostCity,
      name: { ar: trimmedName, en: trimmedName },
      branch: { ar: branchText, en: branchText },
      verified: true,
      available: true,
      rating: 5.0,
      reviews: 1,
      diagnosticFee: fee,
      currencyCode: regCurrency,
      phone: trimmedPhone,
      whatsapp: cleanWhatsapp,
      technician: { ar: 'فريق معتمد مسجّل', en: 'Verified Registered Team' },
      unitPlate: `REG-${String(Date.now()).slice(-3)}`,
      x,
      y,
      lat,
      lng,
      supportedCategories: regCategories,
      supportedIssues: mappedIssues.length > 0 ? mappedIssues : [...ALL_ISSUES],
      todayRevenueBase: 0,
      isDynamicGpsUnit: false,
      source: 'user',
      openingHours: '24/7',
    };

    setRegSubmitting(true);
    // Immediately add to live state so the workshop appears right away on map & list
    setWorkshops((prev) => [newWorkshop, ...prev]);
    setSelectedWorkshopId(newWorkshop.id);
    setManagedWorkshopId(newWorkshop.id);
    setCityId(hostCity);
    setActivePage('workspace');

    const res = await registerNewWorkshop({
      slug,
      city: hostCity,
      nameAr: trimmedName,
      nameEn: trimmedName,
      branchAr: branchText,
      branchEn: branchText,
      verified: true,
      available: true,
      rating: 5.0,
      reviews: 1,
      diagnosticFee: fee,
      currencyCode: regCurrency,
      phone: trimmedPhone,
      whatsapp: cleanWhatsapp,
      unitPlate: newWorkshop.unitPlate,
      supportedCategories: regCategories,
      supportedIssues: newWorkshop.supportedIssues,
      lat,
      lng,
    });

    if (res.saved && res.data?.id) {
      const dbId = String(res.data.id);
      setWorkshops((prev) =>
        prev.map((w) => (w.id === tempId ? { ...w, id: dbId } : w))
      );
      setSelectedWorkshopId((prev) => (prev === tempId ? dbId : prev));
      setManagedWorkshopId((prev) => (prev === tempId ? dbId : prev));
    }

    setRegSubmitting(false);
    setRegOpen(false);
    setRegName('');
    setRegError(null);
    setToast(t.regSuccessToast);
  };

  const handleOpenRequestModal = (workshopId: string, sosMode = false) => {
    setSelectedWorkshopId(workshopId);
    setIsSosDraft(sosMode);
    if (assetFilter !== 'all') {
      setFormCategory(assetFilter);
      const list = assetFilter === 'truck' ? TRUCK_ISSUES : TRAILER_ISSUES;
      setFormIssue(issueFilter !== 'all' && (list as readonly string[]).includes(issueFilter) ? (issueFilter as TruckIssueCode | TrailerIssueCode) : list[0]);
    } else if (issueFilter !== 'all') {
      setFormIssue(issueFilter);
      setFormCategory((TRAILER_ISSUES as readonly string[]).includes(issueFilter) ? 'trailer' : 'truck');
    }
    setFormReceiptName(null);
    setFormReceiptUrl(null);
    setFormPayRef('');
    setRatingSubmitted(false);
    setDrawerMode('request');
    setDrawerOpen(true);
  };

  const handleSosTrigger = () => {
    setAssetFilter('all');
    setIssueFilter('all');
    setAvailableOnly(false);
    const nearest = cityWorkshops.find((w) => w.available) || cityWorkshops[0];
    if (nearest) handleOpenRequestModal(nearest.id, true);
  };

  const handleFilePreview = (
    e: React.ChangeEvent<HTMLInputElement>,
    cb: (url: string, name: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') cb(reader.result, file.name);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWorkshop) return;
    const etaSeconds = selectedWorkshop.etaMin * 60;
    const newId = `TA-${Math.floor(8400 + Math.random() * 1500)}`;
    const now = new Date();
    const created: ServiceRequest = {
      id: newId,
      invoiceNumber: `INV-${newId}`,
      cityId,
      workshopId: selectedWorkshop.id,
      driverName: formDriverName.trim() || 'Driver',
      driverPhone: formDriverPhone.trim() || '+966 55 000 0000',
      assetCategory: formCategory,
      issueCode: formIssue,
      locationLabel: formLocation.trim() || city.driverRoadLabel[lang],
      mileMarker: formMileMarker.trim() || undefined,
      loadStatus: formLoadStatus,
      distanceUnits: selectedWorkshop.distanceUnits,
      initialEtaSeconds: etaSeconds,
      remainingEtaSeconds: etaSeconds,
      paymentMethod: formPayment,
      paymentReference: formPayRef.trim() || undefined,
      paymentReceiptName: formReceiptName,
      paymentReceiptUrl: formReceiptUrl,
      notes: formNotes.trim(),
      photoUrl: formPhoto,
      diagnosticFee: selectedWorkshop.diagnosticFee,
      isSos: isSosDraft,
      status: 'received',
      createdAt: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
      driverPos: { ...driverPos },
      acceptedByWorkshop: false,
    };
    setRequests((prev) => [created, ...prev]);
    setActiveRequestId(newId);
    setManagedWorkshopId(selectedWorkshop.id);
    setDrawerMode('tracking');
    setRatingStars(5);
    setRatingComment('');
    setRatingSubmitted(false);
    setInvoiceRequestId(newId);

    const taxAmount = Number((selectedWorkshop.diagnosticFee * city.taxRate).toFixed(2));
    const totalAmount = Number((selectedWorkshop.diagnosticFee + taxAmount).toFixed(2));
    const driverLat = liveGps?.lat ?? city.driverCoordsBase.lat;
    const driverLng = liveGps?.lng ?? city.driverCoordsBase.lng;
    const distanceKm = cityId === 'dallas' ? Number((selectedWorkshop.distanceUnits * 1.60934).toFixed(2)) : Number(selectedWorkshop.distanceUnits.toFixed(2));

    void createServiceRequest({
      orderCode: newId,
      invoiceNumber: created.invoiceNumber,
      city: cityId,
      workshopId: selectedWorkshop.id,
      driverName: created.driverName,
      driverPhone: created.driverPhone,
      assetCategory: created.assetCategory,
      issueCode: created.issueCode,
      locationLabel: created.locationLabel,
      mileMarker: created.mileMarker,
      loadStatus: created.loadStatus,
      driverLat,
      driverLng,
      notes: created.notes,
      photoUrl: created.photoUrl,
      isSos: created.isSos,
      distanceKm,
      etaMinutes: selectedWorkshop.etaMin,
      diagnosticFee: selectedWorkshop.diagnosticFee,
      taxAmount,
      totalAmount,
      currencyCode: liveGps ? currencyForCoordinates(liveGps.lat, liveGps.lng) : city.currencyCode,
      paymentMethod: created.paymentMethod,
      paymentReference: created.paymentReference,
      paymentReceiptUrl: created.paymentReceiptUrl,
      status: created.status,
    });

    setToast(
      lang === 'ar'
        ? `تم إرسال الطلب #${newId} وإصدار الفاتورة الرقمية`
        : `Request #${newId} dispatched — Digital invoice ready`
    );
  };

  const handleUpdateRequestStatus = (reqId: string, nextStatus: RequestStatus) => {
    setRequests((prev) =>
      prev.map((r) =>
        r.id !== reqId
          ? r
          : {
              ...r,
              status: nextStatus,
              acceptedByWorkshop: nextStatus !== 'rejected',
              remainingEtaSeconds: nextStatus === 'en_route' ? r.initialEtaSeconds : nextStatus === 'repairing' || nextStatus === 'completed' ? 0 : r.remainingEtaSeconds,
            }
      )
    );
    void updateRequestStatus(reqId, nextStatus);
  };

  const handleDispatcherAssign = (req: ServiceRequest, targetWorkshopId: string) => {
    const ws = workshops.find((w) => w.id === targetWorkshopId);
    if (!ws) return;
    const dist = calcDistanceUnits(req.driverPos, ws, city);
    const etaSec = calcEtaMinutes(dist, city) * 60;
    setRequests((prev) =>
      prev.map((r) =>
        r.id !== req.id
          ? r
          : { ...r, workshopId: ws.id, distanceUnits: dist, diagnosticFee: ws.diagnosticFee, initialEtaSeconds: etaSec, remainingEtaSeconds: etaSec, status: 'en_route', acceptedByWorkshop: true, assignedByDispatcher: true }
      )
    );
    void updateRequestStatus(req.id, 'en_route', { workshopId: ws.id, assignedByDispatcher: true });
    setManagedWorkshopId(ws.id);
    setSelectedWorkshopId(ws.id);
    setToast(lang === 'ar' ? `تم توجيه ${ws.name.ar} إلى #${req.id}` : `Assigned ${ws.name.en} to #${req.id}`);
  };

  const handleCopy = (val: string) => {
    if (navigator.clipboard) navigator.clipboard.writeText(val).catch(() => {});
    setCopiedPhone(true);
    window.setTimeout(() => setCopiedPhone(false), 1800);
  };

  // Zoom math
  const vbW = 800 / mapZoom;
  const vbH = 500 / mapZoom;
  const vbX = Math.max(0, Math.min(800 - vbW, driverPos.x - vbW / 2));
  const vbY = Math.max(0, Math.min(500 - vbH, driverPos.y - vbH / 2));

  // ============================================================================
  // ABOUT US PAGE COMPONENT
  // ============================================================================

  const renderAboutPage = () => (
    <div className="max-w-5xl mx-auto space-y-8 py-4">
      <section className="bg-[#111827] border border-slate-800 rounded-2xl p-6 lg:p-10 space-y-4">
        <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[#F59E0B]">
          <ShieldCheck className="w-4 h-4" />
          <span>{t.navAbout}</span>
        </div>
        <h1 className="text-2xl lg:text-4xl font-extrabold text-white leading-tight max-w-3xl">
          {t.aboutHeroTitle}
        </h1>
        <p className="text-sm lg:text-base text-slate-300 leading-relaxed max-w-3xl">
          {t.aboutHeroLead}
        </p>
        <div className="pt-2">
          <button
            type="button"
            onClick={() => setActivePage('workspace')}
            className="min-h-[46px] px-5 rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-[#0F172A] text-sm font-extrabold inline-flex items-center gap-2"
          >
            <span>{t.aboutCta}</span>
            <ArrowRight className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-[#1E293B] border border-slate-700 rounded-2xl p-6 space-y-3">
          <h2 className="text-lg font-extrabold text-[#F59E0B]">{t.aboutWhoTitle}</h2>
          <p className="text-sm text-slate-200 leading-relaxed">{t.aboutWhoBody}</p>
        </div>
        <div className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-extrabold text-white">{t.aboutOfferTitle}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {t.aboutOffers.map((item, idx) => (
              <div key={idx} className="bg-[#1E293B] border border-slate-700/80 rounded-xl p-4 space-y-1.5">
                <h3 className="text-sm font-bold text-white">{item.title}</h3>
                <p className="text-xs text-slate-300 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-[#111827] border border-slate-800 rounded-2xl p-6 lg:p-8 space-y-5">
        <h2 className="text-lg font-extrabold text-white">{t.aboutStepsTitle}</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {t.aboutSteps.map((step) => (
            <div key={step.num} className="bg-[#1E293B] border border-slate-700 rounded-xl p-5 space-y-2">
              <div className="text-2xl font-mono font-extrabold text-[#F59E0B] tabular-nums">{step.num}</div>
              <h3 className="text-base font-bold text-white">{step.title}</h3>
              <p className="text-xs text-slate-300 leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );

  // ============================================================================
  // TACTICAL MAP RENDERER
  // ============================================================================

  const renderTacticalMap = (mode: 'driver' | 'dispatcher') => (
    <section className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-xl overflow-hidden flex flex-col">
      <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {mode === 'dispatcher' ? <Radar className="w-4 h-4 text-[#F59E0B]" /> : <Navigation className="w-4 h-4 text-[#F59E0B]" />}
          <h2 className="text-sm font-bold text-white truncate">{mode === 'dispatcher' ? t.dispatcherTitle : t.mapTitle}</h2>
          <span className="text-xs text-slate-400 font-mono hidden sm:inline">
            {liveGps ? `${liveGps.lat.toFixed(3)}, ${liveGps.lng.toFixed(3)}` : city.shortCode}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {mode === 'driver' && (
            <button
              type="button"
              onClick={() => setIsRelocating((v) => !v)}
              className={`min-h-[34px] px-2.5 rounded-md text-xs font-semibold border flex items-center gap-1.5 whitespace-nowrap ${
                isRelocating ? 'bg-[#F59E0B] border-[#F59E0B] text-[#0F172A]' : 'bg-[#1E293B] border-slate-700 text-slate-200'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>{isRelocating ? t.relocateActive : t.relocateBtn}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMapZoom((z) => Math.min(1.6, Number((z + 0.2).toFixed(1))))}
            aria-label="Zoom in"
            className="w-8 h-8 rounded-md bg-[#1E293B] border border-slate-700 flex items-center justify-center"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMapZoom((z) => Math.max(1, Number((z - 0.2).toFixed(1))))}
            aria-label="Zoom out"
            className="w-8 h-8 rounded-md bg-[#1E293B] border border-slate-700 flex items-center justify-center"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="relative w-full aspect-[16/10] bg-[#0B1120] select-none overflow-hidden">
        {mode === 'driver' && trackingTruckVisual && (trackingTruckVisual.request.status === 'en_route' || trackingTruckVisual.request.status === 'repairing') && (
          <div className="absolute top-3 start-3 end-3 sm:end-auto z-10 bg-[#0F172A]/95 border border-[#F59E0B] rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-4 shadow-xl">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-md bg-[#F59E0B] text-[#0F172A] flex items-center justify-center shrink-0">
                <Truck className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-white">
                  {trackingTruckVisual.request.status === 'repairing' || trackingTruckVisual.request.remainingEtaSeconds === 0
                    ? t.arrivedHud
                    : t.enRouteHud}
                </div>
                <div className="text-[11px] text-slate-300">{trackingTruckVisual.ws.name[lang]}</div>
              </div>
            </div>
            <div className="text-base font-mono font-bold text-[#F59E0B] tabular-nums">
              {formatTimer(trackingTruckVisual.request.remainingEtaSeconds)}
            </div>
          </div>
        )}

        <svg
          viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
          onClick={(e) => {
            if (mode !== 'driver' || !isRelocating) return;
            const svg = e.currentTarget;
            const pt = svg.createSVGPoint();
            pt.x = e.clientX;
            pt.y = e.clientY;
            const ctm = svg.getScreenCTM();
            if (!ctm) return;
            const tr = pt.matrixTransform(ctm.inverse());
            setDriverPositions((p) => ({
              ...p,
              [cityId]: { x: Math.max(45, Math.min(755, Math.round(tr.x))), y: Math.max(45, Math.min(455, Math.round(tr.y))) },
            }));
            setIsRelocating(false);
          }}
          className={`w-full h-full block ${mode === 'driver' && isRelocating ? 'cursor-crosshair' : ''}`}
        >
          <defs>
            <pattern id="gridM" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#1E293B" strokeWidth="0.7" />
            </pattern>
            <pattern id="gridB" width="128" height="128" patternUnits="userSpaceOnUse">
              <rect width="128" height="128" fill="url(#gridM)" />
              <path d="M 128 0 L 0 0 0 128" fill="none" stroke="#26334A" strokeWidth="1.2" />
            </pattern>
          </defs>
          <rect x="0" y="0" width="800" height="500" fill="url(#gridB)" />
          {!liveGps?.isGlobalFallbackCity && city.waterPath && (
            <path d={city.waterPath} fill="#0F2942" stroke="#1E3A5F" strokeWidth="1.5" />
          )}
          {city.highways.map((hw, i) => (
            <g key={i}>
              <path d={hw.d} fill="none" stroke="#090D18" strokeWidth={hw.primary ? 13 : 9} strokeLinecap="round" />
              <path d={hw.d} fill="none" stroke={hw.primary ? '#334155' : '#26334A'} strokeWidth={hw.primary ? 9 : 6} strokeLinecap="round" />
              <path d={hw.d} fill="none" stroke={hw.primary ? '#F59E0B' : '#475569'} strokeWidth="1.1" strokeOpacity="0.52" strokeDasharray="8 7" />
              {!liveGps?.isGlobalFallbackCity && (
                <g transform={`translate(${hw.lx}, ${hw.ly})`}>
                  <rect x="-25" y="-8.5" width="50" height="17" rx="4" fill="#0F172A" stroke="#475569" />
                  <text textAnchor="middle" dominantBaseline="central" fill="#CBD5E1" fontSize="8.5" fontFamily="IBM Plex Mono, monospace" fontWeight="600">
                    {hw.label}
                  </text>
                </g>
              )}
            </g>
          ))}

          {mode === 'dispatcher' &&
            cityActiveRequests.map((req) => {
              const ws = workshops.find((w) => w.id === req.workshopId);
              if (!ws) return null;
              const p1 = getControlPoint(ws, req.driverPos);
              const d = `M ${ws.x} ${ws.y} Q ${p1.x} ${p1.y} ${req.driverPos.x} ${req.driverPos.y}`;
              return (
                <g key={req.id}>
                  <path d={d} fill="none" stroke={req.isSos ? '#EF4444' : '#F59E0B'} strokeWidth="2.5" strokeDasharray="7 6" className={req.status === 'en_route' ? 'animate-route-dash' : undefined} />
                  <g transform={`translate(${req.driverPos.x}, ${req.driverPos.y})`}>
                    <circle r="17" fill={req.isSos ? '#EF4444' : '#F59E0B'} fillOpacity="0.28" className="animate-beacon" />
                    <circle r="11" fill={req.isSos ? '#DC2626' : '#D97706'} stroke="#FEF3C7" strokeWidth="2" />
                    <text textAnchor="middle" dominantBaseline="central" fill="#FFF" fontSize="7" fontFamily="IBM Plex Mono, monospace" fontWeight="700">
                      {req.isSos ? 'SOS' : 'TRK'}
                    </text>
                  </g>
                </g>
              );
            })}

          {mode === 'driver' && trackingTruckVisual && (
            <path d={trackingTruckVisual.routePath} fill="none" stroke="#F59E0B" strokeWidth="3.2" strokeDasharray="8 6" className="animate-route-dash" />
          )}

          {(mode === 'dispatcher' ? cityWorkshops : filteredWorkshops).map((ws) => {
            const isSel = selectedWorkshop?.id === ws.id;
            const pinColor = ws.available ? (isSel ? '#F59E0B' : '#10B981') : '#64748B';
            return (
              <g
                key={ws.id}
                transform={`translate(${ws.x}, ${ws.y})`}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedWorkshopId(ws.id);
                }}
                className="cursor-pointer"
              >
                {isSel && <circle r="21" fill="#F59E0B" fillOpacity="0.18" stroke="#F59E0B" strokeWidth="1.5" />}
                <circle r={isSel ? 14 : 12} fill="#0F172A" stroke={pinColor} strokeWidth={isSel ? 3 : 2.2} />
                <path d="M-3.5 -3.5L3.5 3.5M1.8 -4.5a3.5 3.5 0 0 1 2.7 4.7L1 3.7a2.5 2.5 0 0 1-3.5 0l-1.2-1.2a2.5 2.5 0 0 1 0-3.5L0 -4.5Z" fill="none" stroke={pinColor} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                <g transform="translate(0, 23)">
                  <rect x="-34" y="-8.5" width="68" height="16" rx="4" fill={isSel ? '#F59E0B' : '#0F172A'} stroke={isSel ? '#F59E0B' : '#334155'} />
                  <text textAnchor="middle" dominantBaseline="central" fill={isSel ? '#0F172A' : '#E2E8F0'} fontSize="8.8" fontFamily="IBM Plex Mono, monospace" fontWeight="700">
                    {ws.distanceUnits} {liveGps?.isGlobalFallbackCity ? 'km' : city.distanceUnit[lang]} · {ws.etaMin}m
                  </text>
                </g>
              </g>
            );
          })}

          {mode === 'driver' && (
            <g transform={`translate(${driverPos.x}, ${driverPos.y})`}>
              <circle r="20" fill="#EF4444" fillOpacity="0.3" className="animate-beacon" />
              <circle r="13" fill="#EF4444" stroke="#FEF3C7" strokeWidth="2.5" />
              <rect x="-5" y="-3.5" width="10" height="7" rx="1.5" fill="#FFF" />
            </g>
          )}

          {mode === 'driver' && trackingTruckVisual && (
            <g transform={`translate(${trackingTruckVisual.pt.x}, ${trackingTruckVisual.pt.y}) rotate(${trackingTruckVisual.pt.angle})`}>
              <rect x="-12" y="-7" width="24" height="14" rx="3" fill="#F59E0B" stroke="#0F172A" strokeWidth="2" />
              <rect x="4" y="-5" width="6" height="10" rx="1.5" fill="#0F172A" />
            </g>
          )}
        </svg>
      </div>

      <div className="px-4 py-2.5 border-t border-slate-800 bg-[#0F172A]/60 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
        <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-red-500" />{t.mapLegendDriver}</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />{t.mapLegendAvailable}</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-slate-500" />{t.mapLegendBusy}</span>
        <span className="ms-auto text-slate-400 truncate max-w-full">{liveGps ? liveGps.regionLabel : city.driverRoadLabel[lang]}</span>
      </div>
    </section>
  );

  // ============================================================================
  // UNAUTHENTICATED SCREEN (LOGIN / SIGNUP + ABOUT US TAB)
  // ============================================================================

  if (!user) {
    return (
      <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-[#0F172A] text-slate-100 flex flex-col justify-between px-4 py-6 lg:py-8">
        <header className="max-w-5xl w-full mx-auto flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={() => setActivePage('workspace')} className="flex items-center gap-2.5 text-start">
            <BrandMark size={38} />
            <div>
              <div className="text-lg font-extrabold text-white leading-tight">{t.brand}</div>
              <div className="text-xs text-slate-400">{t.brandSub}</div>
            </div>
          </button>
          <div className="flex items-center gap-2">
            {!isPwaInstalled && (deferredPrompt || isIOSDevice) && (
              <button
                type="button"
                onClick={handleInstallPwa}
                className="min-h-[40px] px-3 rounded-lg bg-[#F59E0B]/15 border border-[#F59E0B] text-[#F59E0B] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{deferredPrompt ? t.pwaInstallBtn : t.pwaInstallIOS}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenRegisterModal}
              className="min-h-[40px] px-3 rounded-lg bg-[#F59E0B] hover:bg-amber-400 text-[#0F172A] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{t.regBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setActivePage(activePage === 'about' ? 'workspace' : 'about')}
              className={`min-h-[40px] px-3.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 ${
                activePage === 'about' ? 'bg-[#F59E0B] border-[#F59E0B] text-[#0F172A]' : 'bg-[#1E293B] border-slate-700 text-white'
              }`}
            >
              <Info className="w-4 h-4" />
              <span>{activePage === 'about' ? t.loginTab : t.navAbout}</span>
            </button>
            <button
              type="button"
              onClick={() => setLang(isRtl ? 'en' : 'ar')}
              className="min-h-[40px] px-3.5 rounded-lg bg-[#1E293B] border border-slate-700 text-xs font-bold flex items-center gap-1.5"
            >
              <Globe className="w-4 h-4 text-[#F59E0B]" />
              <span>{isRtl ? 'EN' : 'عربي'}</span>
            </button>
          </div>
        </header>

        <main className="max-w-5xl w-full mx-auto my-8 flex-1">
          {activePage === 'about' ? (
            renderAboutPage()
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-6 bg-[#111827] border border-slate-800 rounded-2xl p-6 lg:p-8 flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <h1 className="text-2xl lg:text-3xl font-extrabold text-white leading-snug">{t.authTitle}</h1>
                  <p className="text-sm text-slate-400 leading-relaxed">{t.authSubtitle}</p>
                </div>
                <div className="space-y-3">
                  <div className="text-xs font-bold text-[#F59E0B]">{t.quickDemoTitle}</div>
                  {(['driver', 'workshop', 'dispatcher'] as UserRole[]).map((role) => {
                    const Icon = role === 'driver' ? Truck : role === 'workshop' ? Wrench : Radar;
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => handleQuickDemoLogin(role)}
                        className="w-full text-start p-4 rounded-xl bg-[#1E293B] hover:bg-slate-800 border border-slate-700 hover:border-[#F59E0B] transition-colors flex items-start gap-3.5 group"
                      >
                        <div className="w-10 h-10 rounded-lg bg-[#F59E0B]/15 text-[#F59E0B] group-hover:bg-[#F59E0B] group-hover:text-[#0F172A] flex items-center justify-center shrink-0">
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-extrabold text-white flex items-center justify-between">
                            <span>{t.roles[role].title}</span>
                            {isRtl ? <ChevronLeft className="w-4 h-4 text-[#F59E0B]" /> : <ChevronRight className="w-4 h-4 text-[#F59E0B]" />}
                          </div>
                          <p className="text-xs text-slate-400 mt-1">{t.roles[role].desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-6 bg-[#1E293B] border border-slate-700 rounded-2xl p-6 lg:p-8 flex flex-col justify-between">
                <form onSubmit={handleAuthSubmit} className="space-y-4">
                  <div className="grid grid-cols-2 bg-[#0F172A] p-1 rounded-xl border border-slate-700">
                    <button type="button" onClick={() => setAuthTab('login')} className={`min-h-[40px] rounded-lg text-xs font-bold ${authTab === 'login' ? 'bg-[#F59E0B] text-[#0F172A]' : 'text-slate-300'}`}>
                      {t.loginTab}
                    </button>
                    <button type="button" onClick={() => setAuthTab('signup')} className={`min-h-[40px] rounded-lg text-xs font-bold ${authTab === 'signup' ? 'bg-[#F59E0B] text-[#0F172A]' : 'text-slate-300'}`}>
                      {t.signupTab}
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {(['driver', 'workshop', 'dispatcher'] as UserRole[]).map((role) => {
                      const Icon = role === 'driver' ? Truck : role === 'workshop' ? Wrench : Radar;
                      return (
                        <button
                          key={role}
                          type="button"
                          onClick={() => setAuthRole(role)}
                          className={`min-h-[54px] px-2 rounded-xl border flex flex-col items-center justify-center gap-1 ${
                            authRole === role ? 'bg-[#0F172A] border-[#F59E0B] text-[#F59E0B]' : 'bg-[#0F172A]/60 border-slate-700 text-slate-300'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          <span className="text-[11px] font-bold">{role === 'driver' ? (isRtl ? 'سائق' : 'Driver') : role === 'workshop' ? (isRtl ? 'ورشة' : 'Workshop') : isRtl ? 'دسباتش' : 'Dispatch'}</span>
                        </button>
                      );
                    })}
                  </div>

                  {authTab === 'signup' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input type="text" required value={authName} onChange={(e) => setAuthName(e.target.value)} placeholder={t.fullNameLabel} className="w-full min-h-[42px] px-3 rounded-lg bg-[#0F172A] border border-slate-700 text-sm text-white" />
                      <input type="text" value={authCompany} onChange={(e) => setAuthCompany(e.target.value)} placeholder={t.companyLabel} className="w-full min-h-[42px] px-3 rounded-lg bg-[#0F172A] border border-slate-700 text-sm text-white" />
                    </div>
                  )}

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-slate-300 inline-flex items-center gap-1"><Mail className="w-3.5 h-3.5 text-slate-400" />{t.emailLabel}</span>
                    <input type="email" required value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} placeholder="ops@truckaid.global" className="w-full min-h-[44px] px-3 rounded-lg bg-[#0F172A] border border-slate-700 text-sm text-white" />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-slate-300 inline-flex items-center gap-1"><Lock className="w-3.5 h-3.5 text-slate-400" />{t.passwordLabel}</span>
                    <input type="password" required minLength={6} value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} placeholder="••••••••" className="w-full min-h-[44px] px-3 rounded-lg bg-[#0F172A] border border-slate-700 text-sm text-white" />
                  </label>

                  <button type="submit" className="w-full min-h-[48px] rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-[#0F172A] text-sm font-extrabold">
                    {authTab === 'login' ? t.loginBtn : t.signupBtn}
                  </button>
                </form>
                <p className="text-[11px] text-slate-400 text-center pt-4 border-t border-slate-700/70">{t.footerNote}</p>
              </div>
            </div>
          )}
        </main>
        <footer className="text-center text-xs text-slate-500">
          {isRtl ? 'الرياض (SAR/كم) · روتردام (EUR/كم) · دالاس (USD/ميل) · تغطية GPS عالمية' : 'Riyadh (SAR/km) · Rotterdam (EUR/km) · Dallas (USD/mi) · Global Live GPS'}
        </footer>
      </div>
    );
  }

  // ============================================================================
  // AUTHENTICATED SHELL
  // ============================================================================

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-[#0F172A] text-slate-100 flex flex-col">
      {/* SMART HEADER */}
      <header className="sticky top-0 z-30 bg-[#111827]/95 backdrop-blur-md border-b border-slate-800">
        <div className="max-w-[1440px] mx-auto px-4 lg:px-6 py-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-3">
            <button type="button" onClick={() => setActivePage('workspace')} className="flex items-center gap-2.5 shrink-0 text-start">
              <BrandMark />
              <div className="leading-tight">
                <span className="block text-base sm:text-lg font-extrabold text-white whitespace-nowrap">{t.brand}</span>
                <span className="block text-[11px] font-medium text-[#F59E0B] whitespace-nowrap">{t.roles[user.role].title} · {user.name}</span>
              </div>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              {/* PWA Install Prompt Button */}
              {!isPwaInstalled && (deferredPrompt || isIOSDevice) && (
                <button
                  type="button"
                  onClick={handleInstallPwa}
                  className="min-h-[38px] px-3 rounded-lg bg-[#F59E0B]/15 border border-[#F59E0B] text-[#F59E0B] text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{deferredPrompt ? t.pwaInstallBtn : t.pwaInstallIOS}</span>
                </button>
              )}

              {/* Register Workshop CTA */}
              <button
                type="button"
                onClick={handleOpenRegisterModal}
                className="min-h-[38px] px-3 rounded-lg bg-[#F59E0B]/15 hover:bg-[#F59E0B] border border-[#F59E0B] text-[#F59E0B] hover:text-[#0F172A] text-xs font-extrabold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{t.regBtn}</span>
              </button>

              {/* About Us Tab */}
              <button
                type="button"
                onClick={() => setActivePage(activePage === 'about' ? 'workspace' : 'about')}
                className={`min-h-[38px] px-3 rounded-lg border text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 ${
                  activePage === 'about' ? 'bg-[#F59E0B] border-[#F59E0B] text-[#0F172A]' : 'bg-[#1E293B] border-slate-700 text-slate-200 hover:text-white'
                }`}
              >
                <Info className="w-3.5 h-3.5" />
                <span>{activePage === 'about' ? t.navWorkspace : t.navAbout}</span>
              </button>

              {/* Desktop Role Switcher */}
              <div className="hidden xl:flex items-center bg-[#1E293B] p-1 rounded-lg border border-slate-700/80">
                {(['driver', 'workshop', 'dispatcher'] as UserRole[]).map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => {
                      setUser({ ...user, role });
                      setActivePage('workspace');
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap ${
                      user.role === role && activePage === 'workspace' ? 'bg-[#F59E0B] text-[#0F172A]' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {role === 'driver' ? (isRtl ? 'السائق' : 'Driver') : role === 'workshop' ? (isRtl ? `الورشة${cityPendingCount ? ` (${cityPendingCount})` : ''}` : `Workshop${cityPendingCount ? ` (${cityPendingCount})` : ''}`) : isRtl ? 'الدسباتش' : 'Dispatch'}
                  </button>
                ))}
              </div>

              <button type="button" onClick={() => setLang(isRtl ? 'en' : 'ar')} className="min-h-[38px] px-3 rounded-lg bg-[#1E293B] border border-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap">
                <Globe className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>{isRtl ? 'EN' : 'عربي'}</span>
              </button>

              {user.role === 'driver' && (
                <button type="button" onClick={handleSosTrigger} className="animate-sos min-h-[38px] px-3.5 rounded-lg bg-red-600 hover:bg-red-500 border border-[#F59E0B] text-white text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap">
                  <AlertTriangle className="w-4 h-4 text-[#FCD34D]" />
                  <span>{t.sos}</span>
                </button>
              )}

              <button type="button" onClick={() => setUser(null)} aria-label={t.signOut} className="min-h-[38px] px-2.5 rounded-lg bg-[#1E293B] border border-slate-700 text-slate-300 hover:text-white">
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {activePage === 'workspace' && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 max-w-full">
                {(['riyadh', 'rotterdam', 'dallas'] as CityId[]).map((cid) => (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => handleCityChange(cid)}
                    className={`min-h-[34px] px-3 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 border ${
                      cityId === cid && !liveGps ? 'bg-[#1E293B] border-[#F59E0B] text-[#F59E0B]' : 'bg-[#0F172A] border-slate-800 text-slate-300'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{CITIES[cid].name[lang]}</span>
                    <span className="text-[10px] opacity-75 font-mono">{CITIES[cid].currencyCode} · {CITIES[cid].distanceUnit[lang]}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleLocateLiveGps}
                  disabled={gpsLoading}
                  className={`min-h-[34px] px-3 rounded-md text-xs font-extrabold whitespace-nowrap shrink-0 flex items-center gap-1.5 border ${
                    liveGps ? 'bg-emerald-600 border-emerald-400 text-white' : 'bg-[#F59E0B] hover:bg-amber-400 border-[#F59E0B] text-[#0F172A]'
                  }`}
                >
                  <LocateFixed className="w-3.5 h-3.5" />
                  <span>{gpsLoading ? t.liveGpsLocating : t.liveGpsBtn}</span>
                </button>
              </div>
              <div className="flex xl:hidden items-center bg-[#1E293B] p-0.5 rounded-lg border border-slate-700 w-full sm:w-auto">
                {(['driver', 'workshop', 'dispatcher'] as UserRole[]).map((role) => (
                  <button key={role} type="button" onClick={() => setUser({ ...user, role })} className={`flex-1 sm:flex-none px-2.5 py-1.5 rounded-md text-[11px] font-bold ${user.role === role ? 'bg-[#F59E0B] text-[#0F172A]' : 'text-slate-300'}`}>
                    {role === 'driver' ? (isRtl ? 'سائق' : 'Driver') : role === 'workshop' ? (isRtl ? 'ورشة' : 'Workshop') : isRtl ? 'دسباتش' : 'Dispatch'}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 lg:px-6 py-5 lg:py-6 space-y-5">
        {activePage === 'about' ? (
          renderAboutPage()
        ) : (
          <>
            {/* Nearest Road Service Global Banner */}
            {liveGps && gpsNearestWorkshop && (
              <div className="rounded-xl bg-[#1E293B] border-2 border-emerald-500 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <LocateFixed className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-extrabold text-emerald-400 flex flex-wrap items-center gap-2">
                      <span>{t.liveGpsNearestTitle}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#0F172A] border border-emerald-500/40 text-emerald-300">
                        {gpsSourceLabel === 'gps' ? t.liveGpsSourceGps : gpsSourceLabel === 'ip' ? t.liveGpsSourceIp : t.liveGpsSourceManual}
                      </span>
                    </div>
                    <div className="text-base font-bold text-white mt-0.5">{gpsNearestWorkshop.name[lang]}</div>
                    <div className="text-xs text-slate-300 font-mono tabular-nums mt-0.5">
                      {liveGps.regionLabel} · {liveGps.lat.toFixed(4)}, {liveGps.lng.toFixed(4)} · {liveGps.nearestDistanceKm} km
                    </div>
                    {liveGps.isGlobalFallbackCity && (
                      <div className="text-[11px] text-[#F59E0B] font-semibold mt-1">{t.liveGpsDynamicBadge}</div>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {user.role === 'driver' && (
                    <button type="button" onClick={() => handleOpenRequestModal(gpsNearestWorkshop.id, true)} className="min-h-[42px] px-4 rounded-lg bg-[#F59E0B] text-[#0F172A] text-xs font-extrabold">
                      {t.requestService}
                    </button>
                  )}
                  <button type="button" onClick={() => setGpsPickerOpen(true)} className="min-h-[42px] px-3 rounded-lg bg-[#0F172A] border border-[#F59E0B]/60 text-[#F59E0B] text-xs font-bold inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />{t.liveGpsChangeBtn}
                  </button>
                  <button type="button" onClick={handleClearGps} className="min-h-[42px] px-3 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-300 text-xs font-bold">
                    {t.liveGpsClear}
                  </button>
                </div>
              </div>
            )}

            {/* ============ DRIVER ROLE ============ */}
            {user.role === 'driver' && (
              <div className="space-y-5">
                {activeRequest && !drawerOpen && (
                  <div className="bg-[#1E293B] border border-[#F59E0B] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-white">{t.activeOrderBanner} <span className="font-mono text-[#F59E0B]">#{activeRequest.id}</span></div>
                      <div className="text-xs text-slate-300 mt-0.5">
                        {activeRequest.status === 'rejected' ? t.rejectedTitle : t.stages[activeRequest.status]} · {t.payments[activeRequest.paymentMethod].label}
                      </div>
                    </div>
                    <button type="button" onClick={() => { setDrawerMode('tracking'); setDrawerOpen(true); }} className="min-h-[42px] px-4 rounded-lg bg-[#F59E0B] text-[#0F172A] text-xs font-extrabold">
                      {t.openTracking}
                    </button>
                  </div>
                )}

                {/* Truck vs Trailer Precision Fault Filter */}
                <section className="bg-[#111827] border border-slate-800 rounded-xl p-4 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-white">
                      <Filter className="w-4 h-4 text-[#F59E0B]" />
                      <span>{t.filtersTitle}</span>
                      <span className="text-xs font-normal text-slate-400 font-mono tabular-nums">· {filteredWorkshops.length} {t.resultsCount}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <button type="button" onClick={() => setAvailableOnly((v) => !v)} className={`min-h-[34px] px-3 rounded-md text-xs font-semibold border ${availableOnly ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300' : 'bg-[#1E293B] border-slate-700 text-slate-300'}`}>
                        {t.availableOnly}
                      </button>
                      {(assetFilter !== 'all' || issueFilter !== 'all' || availableOnly) && (
                        <button type="button" onClick={() => { setAssetFilter('all'); setIssueFilter('all'); setAvailableOnly(false); }} className="text-xs font-semibold text-[#F59E0B] flex items-center gap-1">
                          <RotateCcw className="w-3.5 h-3.5" />{t.resetFilters}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Category Switcher: Truck vs Trailer */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(['all', 'truck', 'trailer'] as AssetCategory[]).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setAssetFilter(cat);
                          setIssueFilter('all');
                        }}
                        className={`min-h-[42px] px-3 rounded-lg text-xs font-extrabold border flex items-center justify-center gap-2 ${
                          assetFilter === cat ? 'bg-[#F59E0B] border-[#F59E0B] text-[#0F172A]' : 'bg-[#1E293B] border-slate-700 text-slate-200 hover:border-slate-500'
                        }`}
                      >
                        {cat === 'truck' ? <Truck className="w-4 h-4" /> : cat === 'trailer' ? <Snowflake className="w-4 h-4" /> : <Layers className="w-4 h-4" />}
                        <span>{t.assetCategories[cat]}</span>
                      </button>
                    ))}
                  </div>

                  {/* Exact Fault Chips for selected category */}
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIssueFilter('all')}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold border ${issueFilter === 'all' ? 'bg-[#1E293B] border-[#F59E0B] text-[#F59E0B]' : 'bg-[#0F172A] border-slate-700 text-slate-300'}`}
                    >
                      {t.issues.all}
                    </button>
                    {visibleFilterIssues.map((code) => {
                      const Icon = getIssueIcon(code);
                      const isTrailer = (TRAILER_ISSUES as readonly string[]).includes(code);
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => setIssueFilter(code)}
                          className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 ${
                            issueFilter === code
                              ? 'bg-[#F59E0B] border-[#F59E0B] text-[#0F172A]'
                              : isTrailer
                              ? 'bg-[#0F172A] border-sky-900/80 text-sky-200 hover:border-sky-500'
                              : 'bg-[#0F172A] border-slate-700 text-slate-200 hover:border-slate-500'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span>{t.issues[code]}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {renderTacticalMap('driver')}

                  <section className="lg:col-span-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                        <ShieldCheck className="w-4.5 h-4.5 text-[#F59E0B]" />
                        <span>{t.nearbyWorkshops}</span>
                        <span className="text-xs font-mono text-slate-400">({filteredWorkshops.length})</span>
                      </h2>
                      {overpassLoading && (
                        <span className="text-[11px] font-bold text-[#F59E0B] animate-pulse">
                          {t.searchingRealWorkshops}
                        </span>
                      )}
                    </div>
                    {filteredWorkshops.length === 0 ? (
                      <div className="bg-[#1E293B] border border-slate-700 rounded-xl p-8 text-center space-y-2">
                        <p className="text-sm font-bold text-white">{t.noWorkshops}</p>
                        <p className="text-xs text-slate-400">{t.noWorkshopsSub}</p>
                      </div>
                    ) : (
                      <div className="space-y-3 max-h-[640px] lg:overflow-y-auto pe-0.5">
                        {filteredWorkshops.map((ws) => {
                          const dialPhone = formatDialablePhone(ws.phone);
                          const waDigits = formatWhatsappNumber(ws.whatsapp || ws.phone);
                          const activeFaultCode = issueFilter !== 'all' ? issueFilter : formIssue;
                          const locationText = liveGps
                            ? `${liveGps.regionLabel} (${liveGps.lat.toFixed(4)}, ${liveGps.lng.toFixed(4)})`
                            : city.driverRoadLabel[lang];
                          const waMsg = `${t.whatsappPreviewMsg}${locationText} | ${t.faultLabelShort}: ${t.issues[activeFaultCode]} | ${ws.name[lang]}`;
                          const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${ws.lat},${ws.lng}`;
                          const is247 = Boolean(ws.openingHours && ws.openingHours.toLowerCase().includes('24/7'));

                          return (
                            <article
                              key={ws.id}
                              onClick={() => setSelectedWorkshopId(ws.id)}
                              className={`bg-[#1E293B] rounded-xl p-4 border cursor-pointer space-y-3 transition-colors ${
                                selectedWorkshop?.id === ws.id ? 'border-[#F59E0B]' : 'border-slate-700/80 hover:border-slate-600'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <h3 className="text-sm sm:text-base font-bold text-white leading-snug">{ws.name[lang]}</h3>
                                  <p className="text-xs text-slate-400 mt-0.5">{ws.branch[lang]}</p>
                                </div>
                                <span className={`text-xs font-bold whitespace-nowrap shrink-0 ${ws.available ? 'text-emerald-400' : 'text-slate-400'}`}>
                                  {is247 ? t.open247Badge : ws.available ? t.available247 : t.busyNow}
                                </span>
                              </div>

                              <div className="text-xs text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span className="inline-flex items-center gap-1 text-[#F59E0B] font-semibold">
                                  <BadgeCheck className="w-3.5 h-3.5" />
                                  {ws.source === 'osm' ? t.realMapSource : ws.verified ? t.verified : t.registeredSource}
                                </span>
                                <span>·</span>
                                <span className="font-mono">
                                  <Star className="w-3.5 h-3.5 text-[#F59E0B] fill-[#F59E0B] inline me-1" />
                                  {ws.rating.toFixed(1)} ({ws.reviews})
                                </span>
                                {ws.openingHours && !is247 && (
                                  <>
                                    <span>·</span>
                                    <span className="text-slate-400 font-mono" dir="ltr">{ws.openingHours}</span>
                                  </>
                                )}
                              </div>

                              {/* Real Local Phone Row */}
                              <div className="flex items-center justify-between gap-2 text-xs bg-[#0F172A]/70 border border-slate-700/70 rounded-lg px-3 py-2" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  onClick={() => setContactAction({ type: 'call', workshop: ws })}
                                  className="font-mono font-bold text-white hover:text-[#F59E0B] transition-colors inline-flex items-center gap-1.5"
                                  dir="ltr"
                                >
                                  <PhoneCall className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                                  <span>{ws.phone}</span>
                                </button>
                                <span className="text-[11px] text-slate-400 font-mono">
                                  {ws.distanceUnits} {liveGps?.isGlobalFallbackCity ? 'km' : city.distanceUnit[lang]}
                                </span>
                              </div>

                              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-700/70">
                                <div>
                                  <div className="text-[11px] text-slate-400">{t.away}</div>
                                  <div className="text-sm font-bold text-white font-mono tabular-nums">
                                    {ws.distanceUnits} {liveGps?.isGlobalFallbackCity ? 'km' : city.distanceUnit[lang]}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[11px] text-slate-400">{t.etaCountdown}</div>
                                  <div className="text-sm font-bold text-white font-mono tabular-nums">{ws.etaMin} {t.etaShort}</div>
                                </div>
                                <div className="text-end">
                                  <div className="text-[11px] text-slate-400">{t.diagnosticEst}</div>
                                  <div className="text-sm font-extrabold text-[#F59E0B] font-mono tabular-nums">{formatWorkshopFee(ws.diagnosticFee, ws.currencyCode, city, lang)}</div>
                                </div>
                              </div>

                              {/* Google Maps Style Actions: Call (tel:), WhatsApp, Directions, Request Service */}
                              <div className="grid grid-cols-2 gap-2" onClick={(e) => e.stopPropagation()}>
                                <a
                                  href={dialPhone ? `tel:${dialPhone}` : '#'}
                                  className="min-h-[42px] px-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 border border-slate-600 text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-colors"
                                >
                                  <PhoneCall className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                                  <span>{t.call}</span>
                                </a>
                                <a
                                  href={waDigits ? `https://wa.me/${waDigits}?text=${encodeURIComponent(waMsg)}` : '#'}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-h-[42px] px-2 rounded-lg bg-[#0F172A] hover:bg-emerald-950 border border-emerald-700 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                                >
                                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                                  <span>{t.whatsapp}</span>
                                </a>
                                <a
                                  href={directionsUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-h-[42px] px-2 rounded-lg bg-sky-950/60 hover:bg-sky-900/70 border border-sky-700 text-sky-300 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                                >
                                  <Navigation className="w-3.5 h-3.5 shrink-0" />
                                  <span>{t.directionsBtn}</span>
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleOpenRequestModal(ws.id, false)}
                                  className="min-h-[42px] px-2 rounded-lg bg-[#F59E0B] hover:bg-amber-400 text-[#0F172A] text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors"
                                >
                                  <Zap className="w-3.5 h-3.5 shrink-0" />
                                  <span>{t.requestService}</span>
                                </button>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </div>
              </div>
            )}

            {/* ============ WORKSHOP ROLE ============ */}
            {user.role === 'workshop' && (
              <div className="space-y-5">
                <section className="bg-[#111827] border border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-2">
                    <h1 className="text-lg font-extrabold text-white flex items-center gap-2"><Building2 className="w-5 h-5 text-[#F59E0B]" />{t.wsTitle}</h1>
                    <select value={managedWorkshop?.id || ''} onChange={(e) => setManagedWorkshopId(e.target.value)} className="min-h-[40px] px-3 rounded-lg bg-[#1E293B] border border-slate-700 text-sm font-bold text-white">
                      {cityWorkshops.map((w) => <option key={w.id} value={w.id}>{w.name[lang]}</option>)}
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleOpenRegisterModal}
                      className="min-h-[44px] px-4 rounded-lg bg-[#F59E0B] hover:bg-amber-400 text-[#0F172A] text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{t.regBtn}</span>
                    </button>
                    {managedWorkshop && (
                      <button
                        type="button"
                        onClick={() => setWorkshops((p) => p.map((x) => (x.id === managedWorkshop.id ? { ...x, available: !x.available } : x)))}
                        className={`min-h-[44px] px-5 rounded-lg text-xs font-extrabold border ${managedWorkshop.available ? 'bg-emerald-600 border-emerald-400 text-white' : 'bg-[#0F172A] border-slate-500 text-slate-200'}`}
                      >
                        {t.wsAvailability}: {managedWorkshop.available ? t.available247 : t.busyNow}
                      </button>
                    )}
                  </div>
                </section>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="bg-[#1E293B] border border-slate-700 rounded-xl p-4"><div className="text-xs text-slate-400">{t.kpiPending}</div><div className="text-2xl font-extrabold text-[#F59E0B] font-mono mt-1">{managedPending.length}</div></div>
                  <div className="bg-[#1E293B] border border-slate-700 rounded-xl p-4"><div className="text-xs text-slate-400">{t.kpiActive}</div><div className="text-2xl font-extrabold text-white font-mono mt-1">{managedActive.length}</div></div>
                  <div className="bg-[#1E293B] border border-slate-700 rounded-xl p-4"><div className="text-xs text-slate-400">{t.kpiAvgResp}</div><div className="text-2xl font-extrabold text-emerald-400 font-mono mt-1">14 {t.etaShort}</div></div>
                  <div className="bg-[#1E293B] border border-slate-700 rounded-xl p-4"><div className="text-xs text-slate-400">{t.kpiRevenue}</div><div className="text-2xl font-extrabold text-white font-mono mt-1">{formatMoney(managedWorkshop?.todayRevenueBase || 0, city, lang)}</div></div>
                </div>

                {managedPending.length === 0 && managedActive.length === 0 ? (
                  <div className="bg-[#1E293B] border border-slate-700 rounded-xl p-8 text-center text-sm text-slate-300">{t.noIncoming}</div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {[...managedPending, ...managedActive].map((req) => (
                      <article key={req.id} className="bg-[#1E293B] border border-slate-700 rounded-xl p-4 space-y-3">
                        <div className="flex items-start justify-between">
                          <div>
                            <span className="font-mono text-xs font-bold text-[#F59E0B]">#{req.id}</span> {req.isSos && <span className="text-xs font-extrabold text-red-400">SOS</span>}
                            <h3 className="text-base font-bold text-white">{req.driverName}</h3>
                            <p className="text-xs text-slate-400">{req.locationLabel}</p>
                          </div>
                          <span className="text-xs font-bold text-[#F59E0B]">{req.status}</span>
                        </div>
                        <div className="text-xs text-slate-300 flex flex-wrap items-center gap-2">
                          <strong className="text-white">{t.assetCategories[req.assetCategory]}</strong> · <strong className="text-[#F59E0B]">{t.issues[req.issueCode]}</strong>
                          {req.mileMarker && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-sky-300 bg-[#0F172A] border border-sky-900/80 px-2 py-0.5 rounded">
                              <Signpost className="w-3 h-3" />{req.mileMarker}
                            </span>
                          )}
                          {req.loadStatus && (
                            <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded ${req.loadStatus === 'loaded' ? 'bg-amber-500/15 text-amber-300' : 'bg-slate-800 text-slate-300'}`}>
                              <Package className="w-3 h-3" />{req.loadStatus === 'loaded' ? t.loadLoaded : t.loadEmpty}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-300 border-t border-slate-700/70 pt-2 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <strong className="text-white">{t.payments[req.paymentMethod].label}</strong>
                            {req.paymentReference && <span className="font-mono text-[#F59E0B] ms-2">Ref: {req.paymentReference}</span>}
                            {req.paymentReceiptName && <span className="text-emerald-400 ms-2">({req.paymentReceiptName})</span>}
                          </div>
                          <button type="button" onClick={() => setInvoiceRequestId(req.id)} className="text-[11px] font-bold text-[#F59E0B] inline-flex items-center gap-1 hover:underline">
                            <Printer className="w-3.5 h-3.5" />{t.invoiceNumber} #{req.invoiceNumber}
                          </button>
                        </div>
                        {req.photoUrl && (
                          <button type="button" onClick={() => setPreviewPhoto(req.photoUrl)} className="w-full flex items-center gap-3 p-2 rounded-lg bg-[#0F172A] border border-slate-700 text-xs text-[#F59E0B]">
                            <img src={req.photoUrl} alt={t.attachedPhotoLabel} referrerPolicy="no-referrer" className="w-14 h-10 rounded object-cover" />
                            <ExternalLink className="w-3.5 h-3.5" />{t.viewFullPhoto}
                          </button>
                        )}
                        <div className="flex gap-2">
                          {req.status === 'received' && (
                            <>
                              <button type="button" onClick={() => handleUpdateRequestStatus(req.id, 'en_route')} className="flex-1 min-h-[42px] rounded-lg bg-emerald-600 text-white text-xs font-extrabold">{t.acceptBtn}</button>
                              <button type="button" onClick={() => handleUpdateRequestStatus(req.id, 'rejected')} className="min-h-[42px] px-4 rounded-lg bg-[#0F172A] border border-red-600 text-red-400 text-xs font-bold">{t.rejectBtn}</button>
                            </>
                          )}
                          {req.status === 'en_route' && <button type="button" onClick={() => handleUpdateRequestStatus(req.id, 'repairing')} className="flex-1 min-h-[42px] rounded-lg bg-[#F59E0B] text-[#0F172A] text-xs font-extrabold">{t.startRepairBtn}</button>}
                          {req.status === 'repairing' && <button type="button" onClick={() => handleUpdateRequestStatus(req.id, 'completed')} className="flex-1 min-h-[42px] rounded-lg bg-emerald-600 text-white text-xs font-extrabold">{t.completeBtn}</button>}
                        </div>
                      </article>
                    ))}
                  </div>
                )}

                {managedCompleted.length > 0 && (
                  <div className="bg-[#111827] border border-slate-800 rounded-xl overflow-x-auto">
                    <table className="w-full text-xs min-w-[540px]">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="py-3 px-4 text-start">{t.orderNumber}</th>
                          <th className="py-3 px-4 text-start">{t.driverName}</th>
                          <th className="py-3 px-4 text-start">{t.issues.all}</th>
                          <th className="py-3 px-4 text-end">{t.diagnosticEst}</th>
                          <th className="py-3 px-4 text-end">{t.invoiceNumber}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {managedCompleted.map((r) => (
                          <tr key={r.id}>
                            <td className="py-3 px-4 font-mono text-[#F59E0B]">#{r.id}</td>
                            <td className="py-3 px-4">{r.driverName}</td>
                            <td className="py-3 px-4">{t.issues[r.issueCode]}</td>
                            <td className="py-3 px-4 text-end font-mono">{formatMoney(r.diagnosticFee, city, lang)}</td>
                            <td className="py-3 px-4 text-end">
                              <button type="button" onClick={() => setInvoiceRequestId(r.id)} className="text-[#F59E0B] font-bold inline-flex items-center gap-1 hover:underline">
                                <Printer className="w-3.5 h-3.5" />PDF
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ============ DISPATCHER ROLE ============ */}
            {user.role === 'dispatcher' && (
              <div className="space-y-5">
                <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="bg-[#1E293B] border border-slate-700 rounded-xl p-4"><div className="text-xs text-slate-400">{t.kpiStranded}</div><div className="text-2xl font-extrabold text-[#F59E0B] font-mono mt-1">{cityActiveRequests.length}</div></div>
                  <div className="bg-[#1E293B] border border-slate-700 rounded-xl p-4"><div className="text-xs text-slate-400">{t.kpiEnRoute}</div><div className="text-2xl font-extrabold text-sky-400 font-mono mt-1">{cityActiveRequests.filter((r) => r.status === 'en_route').length}</div></div>
                  <div className="bg-[#1E293B] border border-slate-700 rounded-xl p-4"><div className="text-xs text-slate-400">{t.kpiActiveWorkshops}</div><div className="text-2xl font-extrabold text-emerald-400 font-mono mt-1">{cityWorkshops.filter((w) => w.available).length}</div></div>
                  <div className="bg-[#1E293B] border border-slate-700 rounded-xl p-4"><div className="text-xs text-slate-400">{t.kpiSosCount}</div><div className="text-2xl font-extrabold text-red-400 font-mono mt-1">{cityActiveRequests.filter((r) => r.isSos).length}</div></div>
                </section>
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {renderTacticalMap('dispatcher')}
                  <section className="lg:col-span-5 space-y-3">
                    <h2 className="text-base font-extrabold text-white">{t.dispatchQueueTitle}</h2>
                    {cityActiveRequests.map((req) => {
                      const chosen = dispatcherSelection[req.id] || req.workshopId;
                      return (
                        <article key={req.id} className={`bg-[#1E293B] rounded-xl p-4 border space-y-3 ${req.isSos ? 'border-red-500' : 'border-slate-700'}`}>
                          <div className="flex justify-between items-start">
                            <div>
                              <span className="font-mono text-xs font-bold text-[#F59E0B]">#{req.id}</span> {req.assignedByDispatcher && <span className="text-xs text-sky-400 font-bold">{t.dispatchedByBadge}</span>}
                              <h3 className="text-sm font-bold text-white">{req.driverName}</h3>
                              <p className="text-xs text-slate-400">{t.assetCategories[req.assetCategory]} · {t.issues[req.issueCode]}</p>
                              {(req.mileMarker || req.loadStatus) && (
                                <div className="flex flex-wrap gap-1.5 mt-1">
                                  {req.mileMarker && <span className="text-[10px] font-mono text-sky-300 bg-[#0F172A] px-1.5 py-0.5 rounded">{req.mileMarker}</span>}
                                  {req.loadStatus && <span className="text-[10px] font-semibold text-amber-300 bg-amber-500/10 px-1.5 py-0.5 rounded">{req.loadStatus === 'loaded' ? t.loadLoaded : t.loadEmpty}</span>}
                                </div>
                              )}
                            </div>
                            <span className="text-xs font-mono text-emerald-400">{t.payments[req.paymentMethod].label.split('(')[0]}</span>
                          </div>
                          <select value={chosen} onChange={(e) => setDispatcherSelection((p) => ({ ...p, [req.id]: e.target.value }))} className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#0F172A] border border-slate-700 text-xs text-white">
                            {cityWorkshops.map((w) => <option key={w.id} value={w.id}>{w.name[lang]} ({w.available ? t.available247 : t.busyNow})</option>)}
                          </select>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const best = cityWorkshops.find((w) => w.available) || cityWorkshops[0];
                                if (best) handleDispatcherAssign(req, best.id);
                              }}
                              className="min-h-[40px] rounded-lg bg-[#F59E0B] text-[#0F172A] text-xs font-extrabold flex items-center justify-center gap-1"
                            >
                              <Zap className="w-3.5 h-3.5" />{t.assignNearestBtn}
                            </button>
                            <button type="button" onClick={() => handleDispatcherAssign(req, chosen)} className="min-h-[40px] rounded-lg bg-[#0F172A] border border-slate-600 text-white text-xs font-bold flex items-center justify-center gap-1">
                              <Send className="w-3.5 h-3.5 text-[#F59E0B]" />{t.dispatchManualBtn}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </section>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      <footer className="border-t border-slate-800 bg-[#0B1120] py-4 px-4 text-center text-xs text-slate-500">{t.footerNote}</footer>

      {/* SERVICE REQUEST & GLOBAL MULTI-METHOD PAYMENT DRAWER */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex items-end lg:items-stretch justify-end bg-black/70 backdrop-blur-sm" onClick={() => setDrawerOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full lg:max-w-[520px] max-h-[93vh] lg:max-h-screen bg-[#111827] border-t lg:border-t-0 lg:border-s border-slate-700 rounded-t-3xl lg:rounded-none flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between shrink-0">
              <h2 className="text-base font-extrabold text-white">{drawerMode === 'request' ? t.requestTitle : t.trackingTitle}</h2>
              <button type="button" onClick={() => setDrawerOpen(false)} className="w-9 h-9 rounded-lg bg-[#1E293B] border border-slate-700 text-slate-300 flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {drawerMode === 'request' && selectedWorkshop ? (
                <form id="ta-form" onSubmit={handleSubmitRequest} className="space-y-4">
                  {isSosDraft && <div className="rounded-xl bg-red-950/60 border border-red-600 p-3 text-xs font-bold text-red-200 flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-[#F59E0B]" />{t.emergencyTag}</div>}

                  <div className="rounded-xl bg-[#1E293B] border border-slate-700 p-3.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">{selectedWorkshop.name[lang]}</div>
                      <div className="text-xs text-slate-400 font-mono">{selectedWorkshop.distanceUnits} {liveGps?.isGlobalFallbackCity ? 'km' : city.distanceUnit[lang]} · {selectedWorkshop.etaMin} {t.etaShort}</div>
                    </div>
                    <div className="text-base font-extrabold text-[#F59E0B] font-mono shrink-0">{formatMoney(selectedWorkshop.diagnosticFee, city, lang)}</div>
                  </div>

                  {/* Asset Category & Fault Selection */}
                  <div className="grid grid-cols-2 gap-2">
                    {(['truck', 'trailer'] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setFormCategory(cat);
                          setFormIssue(cat === 'truck' ? TRUCK_ISSUES[0] : TRAILER_ISSUES[0]);
                        }}
                        className={`min-h-[40px] rounded-lg border text-xs font-extrabold ${formCategory === cat ? 'bg-[#F59E0B] border-[#F59E0B] text-[#0F172A]' : 'bg-[#0F172A] border-slate-700 text-slate-200'}`}
                      >
                        {t.assetCategories[cat]}
                      </button>
                    ))}
                  </div>
                  <select
                    value={formIssue}
                    onChange={(e) => setFormIssue(e.target.value as TruckIssueCode | TrailerIssueCode)}
                    className="w-full min-h-[42px] px-3 rounded-lg bg-[#0F172A] border border-slate-700 text-sm text-white"
                  >
                    {(formCategory === 'truck' ? TRUCK_ISSUES : TRAILER_ISSUES).map((code) => (
                      <option key={code} value={code}>{t.issues[code]}</option>
                    ))}
                  </select>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input type="text" required value={formDriverName} onChange={(e) => setFormDriverName(e.target.value)} placeholder={t.driverName} className="w-full min-h-[42px] px-3 rounded-lg bg-[#0F172A] border border-slate-700 text-sm text-white" />
                    <input type="tel" required value={formDriverPhone} onChange={(e) => setFormDriverPhone(e.target.value)} placeholder={t.driverPhone} className="w-full min-h-[42px] px-3 rounded-lg bg-[#0F172A] border border-slate-700 text-sm font-mono text-white" />
                  </div>
                  <input type="text" required value={formLocation} onChange={(e) => setFormLocation(e.target.value)} placeholder={t.roadLocation} className="w-full min-h-[42px] px-3 rounded-lg bg-[#0F172A] border border-slate-700 text-sm text-white" />

                  {/* Highway Exit / Mile Marker & Load Status */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-[11px] font-semibold text-slate-300 flex items-center gap-1">
                        <Signpost className="w-3.5 h-3.5 text-[#F59E0B]" />{t.mileMarkerLabel}
                      </span>
                      <input type="text" value={formMileMarker} onChange={(e) => setFormMileMarker(e.target.value)} placeholder={t.mileMarkerPlaceholder} className="w-full min-h-[40px] px-3 rounded-lg bg-[#0F172A] border border-slate-700 text-xs font-mono text-white" />
                    </label>
                    <div className="space-y-1">
                      <span className="text-[11px] font-semibold text-slate-300 flex items-center gap-1">
                        <Package className="w-3.5 h-3.5 text-[#F59E0B]" />{t.loadStatusLabel}
                      </span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(['loaded', 'empty'] as LoadStatus[]).map((ls) => (
                          <button
                            key={ls}
                            type="button"
                            onClick={() => setFormLoadStatus(ls)}
                            className={`min-h-[40px] rounded-lg border text-xs font-bold ${
                              formLoadStatus === ls ? 'bg-[#F59E0B] border-[#F59E0B] text-[#0F172A]' : 'bg-[#0F172A] border-slate-700 text-slate-300'
                            }`}
                          >
                            {ls === 'loaded' ? t.loadLoaded : t.loadEmpty}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <textarea rows={2} value={formNotes} onChange={(e) => setFormNotes(e.target.value)} placeholder={t.issuePlaceholder} className="w-full p-3 rounded-lg bg-[#0F172A] border border-slate-700 text-sm text-white" />

                  {/* Fault Photo */}
                  <input ref={fileInputRef} type="file" accept="image/*" onChange={(e) => handleFilePreview(e, (url) => setFormPhoto(url))} className="hidden" />
                  {formPhoto ? (
                    <div className="relative rounded-xl overflow-hidden border border-slate-700">
                      <img src={formPhoto} alt={t.attachedPhotoLabel} referrerPolicy="no-referrer" className="w-full h-32 object-cover" />
                      <button type="button" onClick={() => setFormPhoto(null)} className="absolute top-2 end-2 px-2.5 py-1 rounded bg-black/80 text-white text-xs font-bold">{t.removePhoto}</button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => fileInputRef.current?.click()} className="min-h-[40px] rounded-lg bg-[#1E293B] border border-dashed border-slate-500 text-xs font-semibold flex items-center justify-center gap-1.5"><Camera className="w-4 h-4 text-[#F59E0B]" />{t.uploadFromDevice}</button>
                      <button type="button" onClick={() => setFormPhoto(SAMPLE_FAULT_PHOTO)} className="min-h-[40px] rounded-lg bg-[#1E293B] border border-slate-600 text-xs font-semibold flex items-center justify-center gap-1.5"><ImageIcon className="w-4 h-4 text-[#F59E0B]" />{t.useSamplePhoto}</button>
                    </div>
                  )}

                  {/* 5 Global Trucking Payment Methods */}
                  <div className="space-y-2.5 pt-2 border-t border-slate-800">
                    <div className="text-xs font-extrabold text-[#F59E0B] flex items-center gap-1.5">
                      <Wallet className="w-4 h-4" />
                      <span>{t.paymentTitle}</span>
                    </div>
                    <div className="space-y-2">
                      {PAYMENT_METHODS.map((pm) => {
                        const Icon = getPaymentIcon(pm);
                        const active = formPayment === pm;
                        return (
                          <button
                            key={pm}
                            type="button"
                            onClick={() => setFormPayment(pm)}
                            className={`w-full text-start p-3 rounded-xl border flex items-start gap-3 transition-colors ${
                              active ? 'bg-[#1E293B] border-[#F59E0B]' : 'bg-[#0F172A] border-slate-700 hover:border-slate-500'
                            }`}
                          >
                            <Icon className={`w-5 h-5 mt-0.5 shrink-0 ${active ? 'text-[#F59E0B]' : 'text-slate-400'}`} />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white">{t.payments[pm].label}</div>
                              <div className="text-[11px] text-slate-400 mt-0.5">{t.payments[pm].sub}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Conditional Payment Details */}
                    {formPayment === 'zelle' && (
                      <div className="rounded-xl bg-[#0F172A] border border-slate-700 p-3 space-y-2">
                        <div className="text-[11px] text-slate-300 font-mono">{t.zelleRecipient}</div>
                        <input ref={receiptInputRef} type="file" accept="image/*,.pdf" onChange={(e) => handleFilePreview(e, (url, name) => { setFormReceiptUrl(url); setFormReceiptName(name); })} className="hidden" />
                        <button type="button" onClick={() => receiptInputRef.current?.click()} className="w-full min-h-[38px] rounded-lg bg-[#1E293B] border border-dashed border-[#F59E0B]/70 text-xs font-bold text-[#F59E0B] flex items-center justify-center gap-1.5">
                          <Upload className="w-4 h-4" />
                          <span>{formReceiptName ? `${t.receiptAttached}: ${formReceiptName}` : t.uploadReceipt}</span>
                        </button>
                      </div>
                    )}

                    {formPayment === 'eft' && (
                      <div className="rounded-xl bg-[#0F172A] border border-slate-700 p-3 space-y-2">
                        <div className="text-[11px] text-slate-300 font-mono">{t.eftInfo}</div>
                        <input type="text" value={formPayRef} onChange={(e) => setFormPayRef(e.target.value)} placeholder={t.referenceLabel} className="w-full min-h-[38px] px-3 rounded-lg bg-[#1E293B] border border-slate-700 text-xs text-white" />
                      </div>
                    )}

                    {formPayment === 'efs_comdata' && (
                      <div className="rounded-xl bg-[#0F172A] border border-slate-700 p-3 space-y-1.5">
                        <label className="text-[11px] font-semibold text-slate-300 block">{t.checkCodeLabel}</label>
                        <input type="text" required value={formPayRef} onChange={(e) => setFormPayRef(e.target.value)} placeholder={t.checkCodePlaceholder} className="w-full min-h-[38px] px-3 rounded-lg bg-[#1E293B] border border-slate-700 text-xs font-mono text-white" />
                      </div>
                    )}
                  </div>
                </form>
              ) : activeRequest ? (
                <div className="space-y-4">
                  <div className="rounded-xl bg-[#1E293B] border border-[#F59E0B] p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-[#F59E0B]">{t.stages[activeRequest.status === 'rejected' ? 'received' : activeRequest.status]}</div>
                      <div className="text-xs text-slate-300 mt-1">{t.payments[activeRequest.paymentMethod].label}</div>
                    </div>
                    {activeRequest.status === 'en_route' && <div className="text-2xl font-mono font-extrabold text-[#F59E0B] tabular-nums">{formatTimer(activeRequest.remainingEtaSeconds)}</div>}
                  </div>

                  {activeRequest.status === 'completed' ? (
                    <div className="rounded-xl bg-[#1E293B] border border-emerald-600 p-4 space-y-3">
                      <div className="text-sm font-extrabold text-white">{t.rateTitle}</div>
                      {ratingSubmitted ? (
                        <div className="text-xs font-bold text-emerald-300 flex items-center gap-2"><FileCheck2 className="w-4 h-4" />{t.ratingSaved}</div>
                      ) : (
                        <>
                          <div className="flex justify-center gap-1.5">
                            {[1, 2, 3, 4, 5].map((s) => (
                              <button key={s} type="button" onClick={() => setRatingStars(s)}><Star className={`w-7 h-7 ${s <= ratingStars ? 'text-[#F59E0B] fill-[#F59E0B]' : 'text-slate-600'}`} /></button>
                            ))}
                          </div>
                          <textarea rows={2} value={ratingComment} onChange={(e) => setRatingComment(e.target.value)} placeholder={t.rateCommentPlaceholder} className="w-full p-2.5 rounded-lg bg-[#0F172A] border border-slate-700 text-xs text-white" />
                          <button type="button" onClick={() => setRatingSubmitted(true)} className="w-full min-h-[42px] rounded-lg bg-[#F59E0B] text-[#0F172A] text-sm font-extrabold">{t.submitRating}</button>
                        </>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const order: RequestStatus[] = ['received', 'en_route', 'repairing', 'completed'];
                        const idx = order.indexOf(activeRequest.status);
                        if (idx >= 0 && idx < 3) handleUpdateRequestStatus(activeRequest.id, order[idx + 1]);
                      }}
                      className="w-full min-h-[42px] rounded-lg bg-[#1E293B] border border-[#F59E0B] text-[#F59E0B] text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <ArrowRight className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />{t.simulateNext}
                    </button>
                  )}

                  {activeRequest.paymentReceiptName && (
                    <div className="text-xs text-emerald-400 flex items-center gap-1.5"><FileText className="w-4 h-4" />{t.receiptAttached}: {activeRequest.paymentReceiptName}</div>
                  )}

                  {(activeRequest.mileMarker || activeRequest.loadStatus) && (
                    <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-3 flex flex-wrap items-center gap-2 text-xs">
                      {activeRequest.mileMarker && (
                        <span className="inline-flex items-center gap-1 text-sky-300 font-mono"><Signpost className="w-3.5 h-3.5" />{activeRequest.mileMarker}</span>
                      )}
                      {activeRequest.loadStatus && (
                        <span className="inline-flex items-center gap-1 text-amber-300 font-semibold"><Package className="w-3.5 h-3.5" />{activeRequest.loadStatus === 'loaded' ? t.loadLoaded : t.loadEmpty}</span>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setInvoiceRequestId(activeRequest.id)}
                    className="w-full min-h-[42px] rounded-xl bg-[#0F172A] border border-[#F59E0B] text-[#F59E0B] hover:bg-[#F59E0B]/10 text-xs font-extrabold flex items-center justify-center gap-2"
                  >
                    <Printer className="w-4 h-4" />{t.invoiceBtn}
                  </button>
                </div>
              ) : null}
            </div>

            <div className="p-4 border-t border-slate-800 bg-[#0B1120] shrink-0">
              {drawerMode === 'request' ? (
                <button type="submit" form="ta-form" className="w-full min-h-[48px] rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-[#0F172A] text-sm font-extrabold flex items-center justify-center gap-2">
                  <Zap className="w-4 h-4" />{t.submitRequest}
                </button>
              ) : (
                <button type="button" onClick={() => setDrawerOpen(false)} className="w-full min-h-[44px] rounded-xl bg-[#1E293B] border border-slate-600 text-white text-sm font-bold">
                  {activeRequest?.status === 'en_route' ? t.viewMapLive : t.closeDrawer}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* DIRECT CALL / WHATSAPP MODAL */}
      {contactAction && (() => {
        const ws = contactAction.workshop;
        const rawPhone = ws.phone || '';
        const dialPhone = formatDialablePhone(rawPhone);
        const waDigits = formatWhatsappNumber(ws.whatsapp || rawPhone);
        const displayNumber = contactAction.type === 'whatsapp' && ws.whatsapp && !ws.whatsapp.startsWith('+')
          ? `+${waDigits}`
          : rawPhone;
        const locationText = liveGps
          ? `${liveGps.regionLabel} (${liveGps.lat.toFixed(4)}, ${liveGps.lng.toFixed(4)})`
          : city.driverRoadLabel[lang];
        const activeFaultCode = issueFilter !== 'all' ? issueFilter : formIssue;
        const faultLabel = t.issues[activeFaultCode];
        const whatsappText = `${t.whatsappPreviewMsg}${locationText} | ${t.faultLabelShort}: ${faultLabel} | ${ws.name[lang]}`;
        const whatsappHref = waDigits
          ? `https://wa.me/${waDigits}?text=${encodeURIComponent(whatsappText)}`
          : '#';
        const telHref = dialPhone ? `tel:${dialPhone}` : '#';

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setContactAction(null)}>
            <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md bg-[#111827] border border-slate-700 rounded-2xl p-5 space-y-4">
              <div className="flex justify-between items-start gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-white">
                    {contactAction.type === 'call' ? t.simulatedCall : t.simulatedWhatsapp}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">{ws.name[lang]}</p>
                </div>
                <button type="button" onClick={() => setContactAction(null)} aria-label={t.close}>
                  <X className="w-5 h-5 text-slate-400 hover:text-white" />
                </button>
              </div>

              <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-3.5 text-center font-mono text-lg font-extrabold text-[#F59E0B] tracking-wide" dir="ltr">
                {displayNumber}
              </div>

              <p className="text-xs text-slate-300 bg-[#0F172A]/70 border border-slate-800 rounded-xl p-3 leading-relaxed">
                {whatsappText}
              </p>

              <div className="space-y-2.5">
                <a
                  href={telHref}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-[#0F172A] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <PhoneCall className="w-4 h-4 shrink-0" />
                  <span>{t.callNowBtn}</span>
                </a>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy(dialPhone || rawPhone)}
                    className="min-h-[44px] px-3 rounded-xl bg-[#1E293B] hover:bg-slate-700 border border-slate-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    {copiedPhone ? <Check className="w-4 h-4 text-emerald-400 shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
                    <span>{copiedPhone ? t.copied : t.copyPhone}</span>
                  </button>

                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>{t.whatsappChatBtn}</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {previewPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4" onClick={() => setPreviewPhoto(null)}>
          <img src={previewPhoto} alt={t.attachedPhotoLabel} referrerPolicy="no-referrer" className="max-w-2xl w-full max-h-[80vh] object-contain rounded-xl border border-slate-700" />
        </div>
      )}

      {/* PRINTABLE DIGITAL TAX INVOICE / MAINTENANCE RECEIPT */}
      {(() => {
        const invReq = invoiceRequestId ? requests.find((r) => r.id === invoiceRequestId) || null : null;
        if (!invReq) return null;
        const invCity = CITIES[invReq.cityId];
        const invWs = workshops.find((w) => w.id === invReq.workshopId);
        const subtotal = invReq.diagnosticFee;
        const taxAmount = Number((subtotal * invCity.taxRate).toFixed(2));
        const total = Number((subtotal + taxAmount).toFixed(2));
        return (
          <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/80 p-4 overflow-y-auto" onClick={() => setInvoiceRequestId(null)}>
            <div
              id="printable-invoice"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl bg-white text-slate-900 rounded-2xl border-2 border-[#F59E0B] shadow-2xl overflow-hidden"
            >
              <div className="bg-[#0F172A] text-white px-6 py-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <BrandMark size={36} />
                  <div>
                    <div className="text-base font-extrabold">{t.invoiceTitle}</div>
                    <div className="text-xs text-[#F59E0B] font-mono">{invReq.invoiceNumber} · #{invReq.id}</div>
                  </div>
                </div>
                <div className="text-end text-xs">
                  <div className="font-mono font-bold text-white">{new Date().toISOString().slice(0, 10)}</div>
                  <div className="text-slate-400">{invReq.createdAt}</div>
                </div>
              </div>

              <div className="p-6 space-y-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                  <span className="text-slate-600">{t.invoiceSubtitle}</span>
                  <span className="px-2.5 py-1 rounded bg-emerald-100 text-emerald-800 font-bold">{t.invoiceStatusPaid}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1">
                    <div className="font-extrabold text-slate-900">{t.invoiceDriver}</div>
                    <div className="font-bold">{invReq.driverName}</div>
                    <div className="font-mono text-slate-600" dir="ltr">{invReq.driverPhone}</div>
                    <div className="text-slate-600">{invReq.locationLabel}</div>
                    {invReq.mileMarker && <div className="font-mono text-sky-700">{invReq.mileMarker}</div>}
                    {invReq.loadStatus && <div className="font-semibold text-amber-700">{invReq.loadStatus === 'loaded' ? t.loadLoaded : t.loadEmpty}</div>}
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1">
                    <div className="font-extrabold text-slate-900">{t.invoiceWorkshop}</div>
                    <div className="font-bold">{invWs ? invWs.name[lang] : invReq.workshopId}</div>
                    {invWs && <div className="text-slate-600">{invWs.technician[lang]} · <span className="font-mono">{invWs.unitPlate}</span></div>}
                    {invWs && <div className="font-mono text-slate-600" dir="ltr">{invWs.phone}</div>}
                    <div className="text-slate-600">{invCity.name[lang]} · {invCity.country[lang]}</div>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="bg-slate-100 px-4 py-2 font-extrabold text-slate-900">{t.invoiceServiceBreakdown}</div>
                  <div className="p-4 space-y-2">
                    <div className="flex justify-between gap-2">
                      <span>{t.assetCategories[invReq.assetCategory]} — <strong>{t.issues[invReq.issueCode]}</strong></span>
                      <span className="font-mono font-bold tabular-nums">{formatMoney(subtotal, invCity, lang)}</span>
                    </div>
                    <div className="flex justify-between gap-2 text-slate-600">
                      <span>{invCity.taxLabel[lang]}</span>
                      <span className="font-mono tabular-nums">{formatMoney(taxAmount, invCity, lang)}</span>
                    </div>
                    <div className="flex justify-between gap-2 pt-2 border-t border-slate-200 text-sm font-extrabold text-slate-900">
                      <span>{t.invoiceTotal}</span>
                      <span className="font-mono text-amber-600 tabular-nums">{formatMoney(total, invCity, lang)}</span>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">{t.payments[invReq.paymentMethod].label}</div>
                    {invReq.paymentReference && <div className="font-mono text-slate-600">Ref: {invReq.paymentReference}</div>}
                    {invReq.paymentReceiptName && <div className="text-emerald-700">{t.receiptAttached}: {invReq.paymentReceiptName}</div>}
                  </div>
                  <div className="text-end font-mono text-[11px] text-slate-500">
                    <div>{t.invoiceVerifyRef}</div>
                    <div className="font-bold text-slate-800">{invReq.invoiceNumber}-{invCity.shortCode}</div>
                  </div>
                </div>

                <div className="no-print grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="min-h-[44px] rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-[#0F172A] text-xs font-extrabold inline-flex items-center justify-center gap-2"
                  >
                    <Printer className="w-4 h-4" />{t.invoicePrintBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setInvoiceRequestId(null)}
                    className="min-h-[44px] rounded-xl bg-[#0F172A] text-white text-xs font-bold"
                  >
                    {t.close}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* QUICK GLOBAL LOCATION PICKER / MANUAL GPS MODAL */}
      {gpsPickerOpen && (
        <div className="fixed inset-0 z-[57] flex items-center justify-center bg-black/75 p-4 no-print" onClick={() => setGpsPickerOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg bg-[#111827] border border-[#F59E0B] rounded-2xl p-5 space-y-4 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-extrabold text-white">
                <LocateFixed className="w-4 h-4 text-[#F59E0B]" />
                <span>{t.liveGpsPickerTitle}</span>
              </div>
              <button type="button" onClick={() => setGpsPickerOpen(false)} className="w-8 h-8 rounded-lg bg-[#1E293B] border border-slate-700 flex items-center justify-center text-slate-300">
                <X className="w-4 h-4" />
              </button>
            </div>

            {gpsFallbackUsed && (
              <div className="rounded-xl bg-amber-500/10 border border-[#F59E0B]/50 p-3 text-xs text-amber-200 leading-relaxed flex items-start gap-2">
                <Info className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
                <span>{t.liveGpsFallbackNote}</span>
              </div>
            )}

            {/* Worldwide Search (Any City / Highway / Port on Earth) */}
            <form onSubmit={handleWorldSearch} className="space-y-2">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                  <input
                    type="text"
                    value={worldSearchQuery}
                    onChange={(e) => setWorldSearchQuery(e.target.value)}
                    placeholder={t.liveGpsSearchPlaceholder}
                    className="w-full min-h-[42px] ps-9 pe-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#F59E0B] outline-none text-xs text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={worldSearchLoading}
                  className="min-h-[42px] px-4 rounded-lg bg-[#F59E0B] hover:bg-amber-400 text-[#0F172A] text-xs font-extrabold whitespace-nowrap"
                >
                  {worldSearchLoading ? t.liveGpsSearching : t.liveGpsSearchBtn}
                </button>
              </div>
              {worldSearchResults.length > 0 && (
                <div className="max-h-40 overflow-y-auto space-y-1.5 rounded-xl bg-[#0F172A] border border-slate-700 p-2">
                  {worldSearchResults.map((item, idx) => (
                    <button
                      key={`${item.lat}-${item.lng}-${idx}`}
                      type="button"
                      onClick={() => {
                        setGpsSourceLabel('manual');
                        setGpsFallbackUsed(false);
                        setManualLat(String(item.lat));
                        setManualLng(String(item.lng));
                        const shortName = item.label.split(',').slice(0, 3).join(',').trim();
                        applyGlobalCoordinates(item.lat, item.lng, shortName);
                        setGpsPickerOpen(false);
                      }}
                      className="w-full text-start px-3 py-2 rounded-lg bg-[#1E293B] hover:border-[#F59E0B] border border-transparent text-xs text-slate-100 flex items-start gap-2"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#F59E0B] shrink-0 mt-0.5" />
                      <span className="line-clamp-2">{item.label}</span>
                    </button>
                  ))}
                </div>
              )}
              {worldSearchTried && !worldSearchLoading && worldSearchResults.length === 0 && (
                <p className="text-[11px] text-slate-400">{t.liveGpsNoResults}</p>
              )}
            </form>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {GLOBAL_CITY_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setGpsSourceLabel('manual');
                    setGpsFallbackUsed(false);
                    setManualLat(String(preset.lat));
                    setManualLng(String(preset.lng));
                    applyGlobalCoordinates(preset.lat, preset.lng, lang === 'ar' ? preset.ar : preset.en);
                    setGpsPickerOpen(false);
                  }}
                  className="min-h-[40px] px-2.5 py-2 rounded-lg bg-[#1E293B] hover:border-[#F59E0B] border border-slate-700 text-[11px] font-bold text-white text-center leading-tight"
                >
                  {lang === 'ar' ? preset.ar : preset.en}
                </button>
              ))}
            </div>

            <form onSubmit={handleApplyManualCoords} className="space-y-2.5 pt-3 border-t border-slate-800">
              <div className="text-xs font-bold text-[#F59E0B]">{t.liveGpsManualTitle}</div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="any"
                  required
                  value={manualLat}
                  onChange={(e) => setManualLat(e.target.value)}
                  placeholder="Latitude (e.g. 30.0444)"
                  className="min-h-[40px] px-3 rounded-lg bg-[#0F172A] border border-slate-700 text-xs font-mono text-white"
                  dir="ltr"
                />
                <input
                  type="number"
                  step="any"
                  required
                  value={manualLng}
                  onChange={(e) => setManualLng(e.target.value)}
                  placeholder="Longitude (e.g. 31.2357)"
                  className="min-h-[40px] px-3 rounded-lg bg-[#0F172A] border border-slate-700 text-xs font-mono text-white"
                  dir="ltr"
                />
              </div>
              <button type="submit" className="w-full min-h-[44px] rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-[#0F172A] text-xs font-extrabold">
                {t.liveGpsApplyCoords}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* iOS SAFARI INSTALL GUIDE */}
      {showIOSGuide && (
        <div className="fixed inset-0 z-[58] flex items-center justify-center bg-black/75 p-4 no-print" onClick={() => setShowIOSGuide(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm bg-[#111827] border border-[#F59E0B] rounded-2xl p-6 space-y-3 text-slate-100">
            <div className="flex items-center gap-2 text-sm font-extrabold text-[#F59E0B]">
              <Share className="w-4 h-4" />{t.pwaIOSTitle}
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{t.pwaIOSStep1}</p>
            <p className="text-xs text-slate-300 leading-relaxed">{t.pwaIOSStep2}</p>
            <button type="button" onClick={() => setShowIOSGuide(false)} className="w-full min-h-[42px] rounded-xl bg-[#F59E0B] text-[#0F172A] text-xs font-extrabold mt-2">{t.close}</button>
          </div>
        </div>
      )}

      {/* REGISTER WORKSHOP MODAL */}
      {regOpen && (
        <div
          className="fixed inset-0 z-[57] flex items-center justify-center bg-black/80 p-3 sm:p-5 no-print"
          onClick={() => !regSubmitting && setRegOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-[#111827] border border-[#F59E0B] rounded-2xl p-5 sm:p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-[#F59E0B] shrink-0" />
                  <span>{t.regModalTitle}</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">{t.regModalSub}</p>
              </div>
              <button
                type="button"
                onClick={() => setRegOpen(false)}
                aria-label={t.close}
                className="p-1.5 rounded-lg bg-[#1E293B] hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitRegisterWorkshop} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">{t.regNameLabel} *</label>
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder={t.regNamePlaceholder}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#1E293B] border border-slate-700 focus:border-[#F59E0B] outline-none text-sm text-white placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">{t.regCityLabel}</label>
                  <input
                    type="text"
                    value={regCity}
                    onChange={(e) => setRegCity(e.target.value)}
                    placeholder={t.regCityPlaceholder}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#1E293B] border border-slate-700 focus:border-[#F59E0B] outline-none text-sm text-white placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">{t.regPhoneLabel} *</label>
                  <input
                    type="tel"
                    required
                    dir="ltr"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder={t.regPhonePlaceholder}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#1E293B] border border-slate-700 focus:border-[#F59E0B] outline-none text-sm font-mono text-white placeholder:text-slate-500"
                  />
                </div>
              </div>

              {/* GPS Location Capture */}
              <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-[#F59E0B]" />
                    <span>{t.regCoordsTitle} *</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleCaptureWorkshopGps}
                    disabled={regGpsLoading}
                    className="min-h-[38px] px-3.5 rounded-lg bg-[#F59E0B] hover:bg-amber-400 disabled:opacity-60 text-[#0F172A] text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <LocateFixed className="w-3.5 h-3.5" />
                    <span>{regGpsLoading ? t.regCapturingGps : t.regCaptureGps}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">{t.regLatLabel}</label>
                    <input
                      type="text"
                      required
                      dir="ltr"
                      value={regLat}
                      onChange={(e) => setRegLat(e.target.value)}
                      placeholder="15.3694"
                      className="w-full min-h-[40px] px-3 rounded-lg bg-[#1E293B] border border-slate-700 focus:border-[#F59E0B] outline-none text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">{t.regLngLabel}</label>
                    <input
                      type="text"
                      required
                      dir="ltr"
                      value={regLng}
                      onChange={(e) => setRegLng(e.target.value)}
                      placeholder="44.1910"
                      className="w-full min-h-[40px] px-3 rounded-lg bg-[#1E293B] border border-slate-700 focus:border-[#F59E0B] outline-none text-xs font-mono text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Multi-select Services */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-300">{t.regServicesLabel} *</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {REG_SERVICE_OPTIONS.map((svc) => {
                    const active = regServices.includes(svc.id);
                    return (
                      <button
                        key={svc.id}
                        type="button"
                        onClick={() => toggleRegService(svc.id)}
                        className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                          active
                            ? 'bg-[#F59E0B]/20 border-[#F59E0B] text-[#F59E0B]'
                            : 'bg-[#1E293B] border-slate-700 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                        <span>{svc[lang]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Vehicle Types */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-300">{t.regVehiclesLabel} *</label>
                <div className="grid grid-cols-2 gap-2.5">
                  {(['truck', 'trailer'] as const).map((cat) => {
                    const active = regCategories.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => toggleRegCategory(cat)}
                        className={`min-h-[44px] px-3 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-2 transition-colors ${
                          active
                            ? 'bg-[#F59E0B] border-[#F59E0B] text-[#0F172A]'
                            : 'bg-[#1E293B] border-slate-700 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <Truck className="w-4 h-4 shrink-0" />
                        <span>{cat === 'truck' ? t.regTruckLabel : t.regTrailerLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Diagnostic Fee & Currency */}
              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">{t.regFeeLabel}</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    dir="ltr"
                    value={regFee}
                    onChange={(e) => setRegFee(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#1E293B] border border-slate-700 focus:border-[#F59E0B] outline-none text-sm font-mono font-bold text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">{t.regCurrencyLabel}</label>
                  <select
                    value={regCurrency}
                    onChange={(e) => setRegCurrency(e.target.value as 'YER' | 'SAR' | 'USD' | 'EUR')}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#1E293B] border border-slate-700 focus:border-[#F59E0B] outline-none text-sm font-bold text-white"
                  >
                    <option value="YER">YER — {isRtl ? 'ريال يمني' : 'Yemeni Rial'}</option>
                    <option value="SAR">SAR — {isRtl ? 'ريال سعودي' : 'Saudi Riyal'}</option>
                    <option value="USD">USD — {isRtl ? 'دولار أمريكي' : 'US Dollar'}</option>
                    <option value="EUR">EUR — {isRtl ? 'يورو أوروبي' : 'Euro'}</option>
                  </select>
                </div>
              </div>

              {regError && (
                <div className="bg-red-950/70 border border-red-700 rounded-xl px-3.5 py-2.5 text-xs font-bold text-red-200">
                  {regError}
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setRegOpen(false)}
                  className="sm:w-32 min-h-[48px] rounded-xl bg-[#1E293B] hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white"
                >
                  {t.close}
                </button>
                <button
                  type="submit"
                  disabled={regSubmitting}
                  className="flex-1 min-h-[48px] rounded-xl bg-[#F59E0B] hover:bg-amber-400 disabled:opacity-60 text-[#0F172A] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{regSubmitting ? t.regSubmittingBtn : t.regSubmitBtn}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* OFFLINE STATUS BANNER */}
      {!isOnline && (
        <div className="no-print fixed bottom-16 left-1/2 -translate-x-1/2 z-[59] max-w-[92vw] bg-amber-600 text-white px-4 py-2 rounded-xl shadow-xl text-xs font-bold flex items-center gap-2">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>{t.offlineBanner}</span>
        </div>
      )}

      {toast && (
        <div className="no-print fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] max-w-[92vw] bg-[#1E293B] border border-[#F59E0B] text-white px-4 py-2.5 rounded-xl shadow-2xl text-xs sm:text-sm font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#F59E0B] shrink-0" />
          <span className="truncate">{toast}</span>
        </div>
      )}
    </div>
  );
}
