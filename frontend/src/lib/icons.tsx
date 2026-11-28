import {
  Apple, Award, Bed, Bike, BookOpen, Brain, Code, Coffee, Droplets, Dumbbell, Flag, Flower, Footprints, GlassWater, GraduationCap,
  HeartPulse, Languages, Layers, Leaf, ListChecks, Lock, type LucideIcon, Moon, Mountain, Music, Notebook, Palette, PenLine, PhoneOff,
  PiggyBank, Pill, RotateCcw, Salad, Shield, Smile, Sparkles, Sprout, Sun, Target, Timer,
} from 'lucide-react';

/** Icon names stored in the database → Lucide components. Unknown names fall back to Sparkles. */
export const HABIT_ICONS: Record<string, LucideIcon> = {
  'book-open': BookOpen,
  'glass-water': GlassWater,
  'graduation-cap': GraduationCap,
  'phone-off': PhoneOff,
  dumbbell: Dumbbell,
  flower: Flower,
  'list-checks': ListChecks,
  'heart-pulse': HeartPulse,
  brain: Brain,
  target: Target,
  sparkles: Sparkles,
  footprints: Footprints,
  moon: Moon,
  sun: Sun,
  bike: Bike,
  apple: Apple,
  pill: Pill,
  coffee: Coffee,
  music: Music,
  'pen-line': PenLine,
  leaf: Leaf,
  droplets: Droplets,
  code: Code,
  languages: Languages,
  'piggy-bank': PiggyBank,
  bed: Bed,
  salad: Salad,
  sprout: Sprout,
  mountain: Mountain,
  lock: Lock,
};

const OTHER: Record<string, LucideIcon> = {
  layers: Layers,
  shield: Shield,
  palette: Palette,
  'rotate-ccw': RotateCcw,
  award: Award,
  notebook: Notebook,
  smile: Smile,
  timer: Timer,
  flag: Flag,
};

export function Icon({ name, className, size = 18, strokeWidth = 1.9 }: { name: string; className?: string; size?: number; strokeWidth?: number }) {
  const C = HABIT_ICONS[name] ?? OTHER[name] ?? Sparkles;
  return <C className={className} size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
}

export const HABIT_COLORS = ['#10b981', '#14b8a6', '#0ea5e9', '#6366f1', '#8b5cf6', '#ec4899', '#f43f5e', '#f59e0b', '#84cc16', '#64748b'];
