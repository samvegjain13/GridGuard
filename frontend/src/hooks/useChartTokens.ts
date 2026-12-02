import { useTheme } from '../context/ThemeContext';

export interface ChartThemeTokens {
  grid: string;
  text: string;
  textMuted: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
  primary: string;
  secondary: string;
  accent: string;
  warning: string;
  danger: string;
  surface: string;
}

/** Chart palette mirrors the CSS design tokens (Voltage & Ink). */
export function useChartTokens(): ChartThemeTokens {
  const { isDark } = useTheme();

  if (isDark) {
    return {
      grid: '#1c222d',
      text: '#9aa3b2',
      textMuted: '#66707f',
      tooltipBg: '#14181f',
      tooltipBorder: '#2a3140',
      tooltipText: '#e9ecf2',
      primary: '#ffb020',
      secondary: '#3fc1cf',
      accent: '#a78bfa',
      warning: '#ff9f45',
      danger: '#ff6166',
      surface: '#10131a',
    };
  }

  return {
    grid: '#e3e0d0',
    text: '#4e5561',
    textMuted: '#7e8593',
    tooltipBg: '#ffffff',
    tooltipBorder: '#cfcbB6',
    tooltipText: '#191c22',
    primary: '#b4690e',
    secondary: '#0e7c94',
    accent: '#6d4fc2',
    warning: '#c77e14',
    danger: '#c93a44',
    surface: '#fbfaf6',
  };
}
