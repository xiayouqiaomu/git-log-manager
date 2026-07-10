import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  DashboardOutlined,
  FileTextOutlined,
  FolderOutlined,
  ToolOutlined,
  SettingOutlined,
  PaperClipOutlined,
  MenuUnfoldOutlined,
} from '@ant-design/icons';

interface SidebarProps {
  collapsed: boolean;
  currentPath: string;
  onNavigate: (path: string) => void;
  onToggleCollapse: () => void;
}

const menuItems = [
  { path: '/', label: '数据总览', icon: <DashboardOutlined /> },
  { path: '/commits', label: '提交记录', icon: <FileTextOutlined /> },
  { path: '/projects', label: '项目管理', icon: <FolderOutlined /> },
  { path: '/tools', label: '开发工具', icon: <ToolOutlined /> },
  { path: '/snippets', label: '文字片段', icon: <PaperClipOutlined /> },
  { path: '/settings', label: '系统设置', icon: <SettingOutlined /> },
];

const Sidebar: React.FC<SidebarProps> = ({ collapsed, currentPath, onNavigate, onToggleCollapse }) => {
  const navigate = useNavigate();

  const handleClick = (path: string) => {
    onNavigate(path);
    navigate(path);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Navigation */}
      <nav style={{ padding: '16px 12px', flex: 1, overflow: 'auto' }}>
        {menuItems.map((item) => {
          const isActive = currentPath === item.path || (item.path !== '/' && currentPath.startsWith(item.path));
          return (
            <div
              key={item.path}
              onClick={() => handleClick(item.path)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: collapsed ? 0 : '10px',
                padding: '9px 12px',
                borderRadius: '6px',
                cursor: 'pointer',
                transition: 'all 200ms ease',
                color: isActive ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                background: isActive ? 'var(--color-primary-light)' : 'transparent',
                fontWeight: isActive ? 600 : 500,
                fontSize: '14px',
                justifyContent: collapsed ? 'center' : 'flex-start',
                marginBottom: '2px',
              }}
              onMouseEnter={(e) => {
                if (!isActive) {
                  e.currentTarget.style.background = 'var(--color-bg-tertiary)';
                  e.currentTarget.style.color = 'var(--color-text)';
                }
              }}
              onMouseLeave={(e) => {
                if (!isActive) {
                  e.currentTarget.style.background = 'transparent';
                  e.currentTarget.style.color = 'var(--color-text-secondary)';
                }
              }}
            >
              <span style={{ fontSize: '16px', flexShrink: 0 }}>{item.icon}</span>
              {!collapsed && item.label}
            </div>
          );
        })}
      </nav>

      {/* Collapse toggle */}
      {collapsed && (
        <div style={{ padding: '12px 16px', borderTop: '1px solid var(--color-border)' }}>
          <div
            onClick={onToggleCollapse}
            style={{
              textAlign: 'center',
              cursor: 'pointer',
              color: 'var(--color-text-tertiary)',
              fontSize: '12px',
              padding: '4px',
            }}
          >
            <MenuUnfoldOutlined />
          </div>
        </div>
      )}
    </div>
  );
};

export default Sidebar;
