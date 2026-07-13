import React from 'react';
import { Button } from 'antd';
import {
  MinusOutlined,
  BlockOutlined,
  ExpandOutlined,
  CloseOutlined,
  MoonOutlined,
  SunOutlined,
} from '@ant-design/icons';
import type { ElectronAPI } from '../../../../preload/index';

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

interface TitleBarProps {
  isMaximized: boolean;
  isDark: boolean;
  onToggleTheme: (origin: { x: number; y: number }) => void;
}

const TitleBar: React.FC<TitleBarProps> = ({ isMaximized, isDark, onToggleTheme }) => {
  const handleMinimize = () => {
    window.electronAPI?.windowMinimize();
  };

  const handleMaximize = () => {
    window.electronAPI?.windowMaximize();
  };

  const handleClose = () => {
    window.electronAPI?.windowClose();
  };

  return (
    <div
      style={{
        height: 'var(--titlebar-height, 40px)',
        background: 'var(--color-bg-secondary)',
        borderBottom: '1px solid var(--color-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 16px',
        WebkitAppRegion: 'drag',
        userSelect: 'none',
        flexShrink: 0,
      }}
    >
      {/* Left side - Logo and title */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <div
          style={{
            width: '20px',
            height: '20px',
            background: 'var(--color-primary)',
            borderRadius: '4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'white',
            fontSize: '11px',
            fontWeight: 700,
            fontFamily: 'var(--font-mono)',
          }}
        >
          G
        </div>
        <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-text)' }}>
          码记
        </span>
      </div>

      {/* Right side - Theme toggle + Window controls */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
          WebkitAppRegion: 'no-drag',
        }}
      >
        <Button
          type="text"
          size="small"
          className="theme-toggle-button"
          icon={
            <span className="theme-toggle-icon" key={isDark ? 'light' : 'dark'}>
              {isDark ? <SunOutlined /> : <MoonOutlined />}
            </span>
          }
          onClick={(event) => onToggleTheme({ x: event.clientX, y: event.clientY })}
          title={isDark ? '切换到亮色模式' : '切换到暗色模式'}
          aria-label={isDark ? '切换到亮色模式' : '切换到暗色模式'}
          style={{
            width: '28px',
            height: '28px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: '6px',
            fontSize: '14px',
          }}
        />
        <Button
          type="text"
          size="small"
          icon={<MinusOutlined />}
          onClick={handleMinimize}
          style={{
            width: '28px',
            height: '28px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: '6px',
          }}
        />
        <Button
          type="text"
          size="small"
          icon={isMaximized ? <BlockOutlined /> : <ExpandOutlined />}
          onClick={handleMaximize}
          style={{
            width: '28px',
            height: '28px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: '6px',
          }}
        />
        <Button
          type="text"
          size="small"
          icon={<CloseOutlined />}
          onClick={handleClose}
          style={{
            width: '28px',
            height: '28px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: '6px',
          }}
          danger
        />
      </div>
    </div>
  );
};

export default TitleBar;
