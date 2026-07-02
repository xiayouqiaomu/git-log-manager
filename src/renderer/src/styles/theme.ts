import type { ThemeConfig } from 'antd';

const theme: ThemeConfig = {
  token: {
    colorPrimary: '#10b981',
    colorPrimaryHover: '#059669',
    colorPrimaryBg: '#ecfdf5',
    fontFamily: "'PingFang SC', 'Microsoft YaHei', -apple-system, sans-serif",
    borderRadius: 8,
    controlHeight: 36,
  },
  components: {
    Button: {
      primaryShadow: '0 1px 2px rgba(16, 185, 129, 0.3)',
    },
    Card: {
      borderRadiusLG: 8,
    },
  },
};

export default theme;
