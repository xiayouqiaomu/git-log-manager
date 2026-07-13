import React, { useEffect, useState, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import { ConfigProvider, Layout, message } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { getTheme } from './styles/theme';
import { ThemeProvider } from './contexts/ThemeContext';
import Sidebar from './components/Layout/Sidebar';
import TitleBar from './components/Layout/TitleBar';
import Dashboard from './pages/Dashboard';
import Commits from './pages/Commits';
import Projects from './pages/Projects';
import Toolbox from './pages/Toolbox';
import Snippets from './pages/Snippets';
import Settings from './pages/Settings';
import type { ElectronAPI } from '../../../preload/index';

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

const { Sider, Content } = Layout;

const THEME_STORE_KEY = 'app:theme';

interface ThemeToggleOrigin {
  x: number;
  y: number;
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (updateCallback: () => void) => { finished: Promise<void> };
};

const App: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const [themeLoaded, setThemeLoaded] = useState(false);

  // Load theme preference from electron-store
  useEffect(() => {
    if (window.electronAPI?.storeGet) {
      window.electronAPI.storeGet(THEME_STORE_KEY).then((value: unknown) => {
        if (typeof value === 'boolean') {
          setIsDark(value);
        }
        setThemeLoaded(true);
      });
    } else {
      setThemeLoaded(true);
    }
  }, []);

  // Apply theme to document
  useEffect(() => {
    if (!themeLoaded) return;
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  }, [isDark, themeLoaded]);

  const handleToggleTheme = useCallback((origin: ThemeToggleOrigin) => {
    const nextTheme = !isDark;
    const applyTheme = () => {
      setIsDark(nextTheme);
      window.electronAPI?.storeSet(THEME_STORE_KEY, nextTheme);
    };

    const root = document.documentElement;
    const transitionDocument = document as ViewTransitionDocument;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (!transitionDocument.startViewTransition || reducedMotion) {
      applyTheme();
      return;
    }

    root.style.setProperty('--theme-transition-x', `${origin.x}px`);
    root.style.setProperty('--theme-transition-y', `${origin.y}px`);
    root.classList.add('theme-transition');

    const transition = transitionDocument.startViewTransition(() => {
      flushSync(applyTheme);
    });

    transition.finished.finally(() => {
      root.classList.remove('theme-transition');
    });
  }, [isDark]);

  useEffect(() => {
    // Listen for maximize changes from main process
    if (window.electronAPI?.onWindowMaximize) {
      window.electronAPI.onWindowMaximize((maximized: boolean) => {
        setIsMaximized(maximized);
      });
    }

    if (window.electronAPI?.windowIsMaximized) {
      window.electronAPI.windowIsMaximized().then(setIsMaximized);
    }
  }, []);

  const handleNavigate = (path: string) => {
    navigate(path);
  };

  return (
    <ConfigProvider theme={getTheme(isDark)} locale={zhCN}>
      <ThemeProvider isDark={isDark}>
      <Layout style={{ height: '100vh', overflow: 'hidden' }}>
        <TitleBar isMaximized={isMaximized} isDark={isDark} onToggleTheme={handleToggleTheme} />
        <Layout style={{ display: 'flex', flexDirection: 'row', flex: 1, overflow: 'hidden' }}>
          <Sider
            width={240}
            collapsedWidth={64}
            collapsed={sidebarCollapsed}
            style={{
              background: 'var(--color-bg-secondary)',
              borderRight: '1px solid var(--color-border)',
              overflow: 'auto',
            }}
          >
            <Sidebar
              collapsed={sidebarCollapsed}
              currentPath={location.pathname}
              onNavigate={handleNavigate}
              onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
            />
          </Sider>
          <Content
            style={{
              flex: 1,
              overflow: 'auto',
              background: 'var(--color-bg)',
            }}
          >
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/commits" element={<Commits />} />
              <Route path="/commits/:project" element={<Commits />} />
              <Route path="/projects" element={<Projects />} />
              <Route path="/tools" element={<Toolbox />} />
              <Route path="/tools/:toolId" element={<Toolbox />} />
              <Route path="/snippets" element={<Snippets />} />
              <Route path="/settings" element={<Settings />} />
            </Routes>
          </Content>
        </Layout>
      </Layout>
      </ThemeProvider>
    </ConfigProvider>
  );
};

export default App;
