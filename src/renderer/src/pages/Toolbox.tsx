import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Typography, Card, message } from 'antd';
import { StarOutlined, StarFilled, ToolOutlined } from '@ant-design/icons';
import { tools, defaultFavorites, type ToolDefinition } from '../components/Toolbox';

const { Text } = Typography;

const Toolbox: React.FC = () => {
  const { toolId } = useParams<{ toolId?: string }>();
  const navigate = useNavigate();

  const [favorites, setFavorites] = useState<string[]>(defaultFavorites);
  const [favoritesLoaded, setFavoritesLoaded] = useState(false);

  // 加载收藏
  useEffect(() => {
    const loadFavorites = async () => {
      try {
        if (window.electronAPI?.storeGet) {
          const saved = await window.electronAPI.storeGet('tool-favorites');
          if (Array.isArray(saved) && saved.length > 0) {
            setFavorites(saved);
          }
        }
      } catch {
        // 使用默认值
      }
      setFavoritesLoaded(true);
    };
    loadFavorites();
  }, []);

  // 持久化收藏
  const saveFavorites = useCallback(
    async (newFavorites: string[]) => {
      try {
        if (window.electronAPI?.storeSet) {
          await window.electronAPI.storeSet('tool-favorites', newFavorites);
        }
      } catch {
        message.error('保存收藏失败');
      }
    },
    []
  );

  // 切换收藏状态
  const toggleFavorite = useCallback(
    (id: string, e: React.MouseEvent) => {
      e.stopPropagation();
      setFavorites((prev) => {
        const next = prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id];
        saveFavorites(next);
        return next;
      });
    },
    [saveFavorites]
  );

  // 当前选中的工具 ID — 默认选中第一个非收藏工具（如果 URL 没有指定）
  const activeToolId = useMemo(() => {
    if (toolId && tools.some((t) => t.id === toolId)) {
      return toolId;
    }
    // 优先选收藏中的第一个，否则选第一个
    if (favorites.length > 0 && tools.some((t) => t.id === favorites[0])) {
      return favorites[0];
    }
    return tools[0]?.id || '';
  }, [toolId, favorites]);

  // 按分类分组工具
  const groupedTools = useMemo(() => {
    const groups: { category: string; items: ToolDefinition[] }[] = [];

    // 收藏分组
    const favoriteTools = favorites
      .map((id) => tools.find((t) => t.id === id))
      .filter(Boolean) as ToolDefinition[];
    if (favoriteTools.length > 0) {
      groups.push({ category: '★ 收藏', items: favoriteTools });
    }

    // 按分类分组其他工具
    const categoryMap = new Map<string, ToolDefinition[]>();
    tools.forEach((tool) => {
      if (!favorites.includes(tool.id)) {
        const existing = categoryMap.get(tool.category) || [];
        existing.push(tool);
        categoryMap.set(tool.category, existing);
      }
    });

    categoryMap.forEach((items, category) => {
      groups.push({ category, items });
    });

    return groups;
  }, [favorites]);

  // 选中的工具组件
  const ActiveComponent = useMemo(() => {
    const tool = tools.find((t) => t.id === activeToolId);
    return tool ? tool.component : null;
  }, [activeToolId]);

  const activeTool = useMemo(() => tools.find((t) => t.id === activeToolId), [activeToolId]);

  // 切换工具
  const selectTool = useCallback(
    (id: string) => {
      navigate(`/tools/${id}`, { replace: true });
    },
    [navigate]
  );

  // 当 URL 无 toolId 时自动跳转
  useEffect(() => {
    if (!toolId && activeToolId && favoritesLoaded) {
      navigate(`/tools/${activeToolId}`, { replace: true });
    }
  }, [toolId, activeToolId, favoritesLoaded, navigate]);

  return (
    <div style={{ padding: '28px 32px', overflow: 'hidden', height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* 顶部标题栏 */}
      <div style={{ marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexShrink: 0 }}>
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 700, margin: 0, marginBottom: '4px' }}>开发工具</h1>
          <p style={{ fontSize: '14px', color: 'var(--color-text-secondary)', margin: 0 }}>
            {activeTool ? activeTool.description : '开发者常用工具集'}
          </p>
        </div>
      </div>

      {/* 主体内容：左右分栏 */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
      {/* 左侧导航 */}
      <Card
        style={{
          width: '240px',
          minWidth: '240px',
          marginRight: '16px',
          borderRadius: '10px',
          border: '1px solid var(--color-border)',
          overflow: 'auto',
        }}
        styles={{ body: { padding: '8px 0' } }}
      >
        {groupedTools.map((group) => (
          <div key={group.category} style={{ marginBottom: '2px' }}>
            <div
              style={{
                padding: '12px 16px 6px',
                fontSize: '12px',
                fontWeight: 500,
                color: 'var(--color-text-secondary)',
              }}
            >
              {group.category}
            </div>
            {group.items.map((tool) => {
              const isActive = tool.id === activeToolId;
              const isFav = favorites.includes(tool.id);
              return (
                <div
                  key={tool.id}
                  onClick={() => selectTool(tool.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    margin: '0 8px',
                    padding: '10px 12px',
                    cursor: 'pointer',
                    borderRadius: '6px',
                    background: isActive ? 'var(--color-primary-50)' : 'transparent',
                    color: isActive ? 'var(--color-primary)' : 'var(--color-text)',
                    fontWeight: isActive ? 600 : 400,
                    fontSize: '13px',
                    transition: 'all 150ms ease',
                  }}
                  onMouseEnter={(e) => {
                    if (!isActive) {
                      (e.currentTarget as HTMLDivElement).style.background = 'var(--color-bg)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive) {
                      (e.currentTarget as HTMLDivElement).style.background = 'transparent';
                    }
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {tool.name}
                    </div>
                    <Text
                      type="secondary"
                      style={{
                        fontSize: '11px',
                        display: 'block',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {tool.description}
                    </Text>
                  </div>
                  <span
                    onClick={(e) => toggleFavorite(tool.id, e)}
                    style={{
                      cursor: 'pointer',
                      fontSize: '14px',
                      color: isFav ? 'var(--color-primary)' : 'transparent',
                      display: 'inline-flex',
                      alignItems: 'center',
                      flexShrink: 0,
                      marginLeft: '4px',
                      transition: 'color 150ms ease',
                      opacity: isFav ? 1 : 0,
                    }}
                    title={isFav ? '取消收藏' : '添加收藏'}
                    onMouseEnter={(e) => {
                      if (!isFav) {
                        (e.currentTarget as HTMLSpanElement).style.opacity = '1';
                        (e.currentTarget as HTMLSpanElement).style.color = 'var(--color-text-tertiary)';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!isFav) {
                        (e.currentTarget as HTMLSpanElement).style.opacity = '0';
                      }
                    }}
                  >
                    {isFav ? <StarFilled /> : <StarOutlined />}
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </Card>

      {/* 右侧工作区 */}
      <div
        style={{
          flex: 1,
          overflow: 'auto',
          padding: '0 0 24px 0',
          background: 'var(--color-bg)',
        }}
      >
        <Card
          style={{ borderRadius: '10px', border: '1px solid var(--color-border)' }}
          styles={{ body: { padding: '24px' } }}
        >
          {ActiveComponent ? (
            <ActiveComponent />
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                height: '60%',
                minHeight: '300px',
                color: 'var(--color-text-tertiary)',
              }}
            >
              <ToolOutlined style={{ fontSize: '48px', marginBottom: '16px', opacity: 0.3 }} />
              <Text type="secondary">请从左侧选择一个工具</Text>
            </div>
          )}
        </Card>
      </div>
      </div>
    </div>
  );
};

export default Toolbox;
