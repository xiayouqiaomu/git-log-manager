import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Spin, message, Modal } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import ProjectCard from '../components/Projects/ProjectCard';
import AddProjectModal from '../components/Project/AddProjectModal';

const Projects: React.FC = () => {
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<any[]>([]);
  const [addModalOpen, setAddModalOpen] = useState(false);

  // 加载项目列表
  const loadProjects = useCallback(async () => {
    try {
      setLoading(true);
      const api = window.electronAPI;
      if (!api) return;

      const data = await api.projectList() as any[];
      setProjects(data || []);
    } catch (err) {
      console.error('加载项目列表失败:', err);
      message.error('加载项目列表失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  // 删除项目
  const handleDelete = (project: any) => {
    Modal.confirm({
      title: '确认删除',
      content: `确定要删除项目「${project.name}」吗？此操作不可恢复。`,
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        try {
          await window.electronAPI?.projectRemove(project.id);
          setProjects(prev => prev.filter(p => p.id !== project.id));
          message.success('项目已删除');
        } catch (err: any) {
          message.error(`删除失败: ${err?.message || ''}`);
        }
      },
    });
  };

  // 添加项目后刷新
  const handleAdded = () => {
    loadProjects();
  };

  // 双击跳转
  const handleDoubleClick = (projectId: number) => {
    navigate(`/commits?project=${projectId}`);
  };

  return (
    <div style={{ padding: '28px 32px', overflow: 'auto', height: '100%' }}>
      {/* 顶部操作栏 */}
      <div style={{ marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 700, margin: 0, marginBottom: '4px' }}>项目管理</h1>
          <p style={{ fontSize: '14px', color: 'var(--color-text-secondary)', margin: 0 }}>
            管理本地 Git 项目
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => setAddModalOpen(true)}
          >
            添加项目
          </Button>
        </div>
      </div>

      {/* 加载状态 */}
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '80px 0' }}>
          <Spin size="large" />
        </div>
      ) : (
        <>
          {/* 卡片网格 */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
              gap: '16px',
            }}
          >
            {projects.map(project => (
              <ProjectCard
                key={project.id}
                project={project}
                onDoubleClick={() => handleDoubleClick(project.id)}
                onDelete={() => handleDelete(project)}
              />
            ))}

            {/* 添加项目入口卡片 */}
            <div
              onClick={() => setAddModalOpen(true)}
              style={{
                border: '2px dashed var(--color-border)',
                borderRadius: '10px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '200px',
                cursor: 'pointer',
                transition: 'all var(--transition)',
                background: 'transparent',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = 'var(--color-primary)';
                e.currentTarget.style.background = 'var(--color-primary-50)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = 'var(--color-border)';
                e.currentTarget.style.background = 'transparent';
              }}
            >
              <PlusOutlined
                style={{
                  fontSize: '32px',
                  color: 'var(--color-text-tertiary)',
                  marginBottom: '12px',
                }}
              />
              <span style={{ color: 'var(--color-text-secondary)', fontSize: '14px' }}>添加项目</span>
            </div>
          </div>

          {/* 项目为空提示 */}
          {projects.length === 0 && (
            <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--color-text-tertiary)', fontSize: '14px' }}>
              暂无项目，点击"添加项目"开始
            </div>
          )}
        </>
      )}

      {/* 添加项目弹窗 */}
      <AddProjectModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onAdded={handleAdded}
      />
    </div>
  );
};

export default Projects;
