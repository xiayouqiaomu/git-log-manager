import type { ThemeConfig } from 'antd';
import { theme as antdTheme } from 'antd';

const lightTheme: ThemeConfig = {
  algorithm: antdTheme.defaultAlgorithm,
  token: {
    colorPrimary: '#D97D00',
    colorPrimaryHover: '#B86800',
    colorPrimaryBg: 'rgba(217, 125, 0, 0.1)',
    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    borderRadius: 6,
    controlHeight: 36,
  },
  components: {
    Button: {
      primaryShadow: '0 1px 2px rgba(217, 125, 0, 0.3)',
    },
    Card: {
      borderRadiusLG: 6,
    },
    Layout: {
      bodyBg: '#F5F0E8',
      headerBg: '#EDE8DC',
      siderBg: '#EDE8DC',
    },
  },
};

const darkTheme: ThemeConfig = {
  algorithm: antdTheme.darkAlgorithm,
  token: {
    colorPrimary: '#E89030',
    colorPrimaryHover: '#F0A040',
    colorPrimaryBg: 'rgba(232, 144, 48, 0.15)',
    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    borderRadius: 6,
    controlHeight: 36,
  },
  components: {
    Button: {
      primaryShadow: '0 1px 2px rgba(232, 144, 48, 0.3)',
    },
    Card: {
      borderRadiusLG: 6,
    },
    Layout: {
      bodyBg: '#1A1816',
      headerBg: '#201E1B',
      siderBg: '#201E1B',
    },
  },
};

export function getTheme(isDark: boolean): ThemeConfig {
  return isDark ? darkTheme : lightTheme;
}

export { lightTheme };
export default lightTheme;