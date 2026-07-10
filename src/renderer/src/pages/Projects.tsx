import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Spin, message, Modal } from 'antd';
import { PlusOutlined, ScanOutlined } from '@ant-design/icons';
import ProjectCard from '../components/Projects/ProjectCard';
import ProjectHealthPanel from '../components/Projects/ProjectHealthPanel';
import AddProjectModal from '../components/Project/AddProjectModal';

// JSON 序列化 Map 辅助函数
function mapToObject(map: Map<number, HealthReport>): Record<number, HealthReport> {
  const obj: Record<number, HealthReport> = {};
  map.forEach((v, k) => { obj[k] = v; });
  return obj;
}

function objectToMap(obj: Record<number, HealthReport>): Map<number, HealthReport> {
  const map = new Map<number, HealthReport>();
  for (const [k, v] of Object.entries(obj)) {
    map.set(Number(k), v as HealthReport);
  }
  return map;
}

interface HealthReport {
  projectId: number;
  projectPath: string;
  projectName: string;
  score: number;
  dependencies: DepScanResult;
  codeScale: CodeScaleData;
  branches: BranchScanResult;
  lastScanTime: string;
}

interface DepScanResult {
  projectPath: string;
  projectName: string;
  deps: Record<string, string>;
  issues: DepIssue[];
  score: number;
}

interface DepIssue {
  name: string;
  currentVersion: string;
  expectedVersion: string;
  status: 'latest' | 'minor-behind' | 'major-behind' | 'inconsistent';
  suggestion: string;
}

interface CodeScaleData {
  weeks: { week: string; insertions: number; deletions: number; commits: number }[];
  totalFiles: number;
  netLines: number;
  recentActivity: number;
  score: number;
}

interface BranchScanResult {
  branches: { name: string; lastCommitDate: string; status: 'active' | 'merged-not-deleted' | 'zombie'; suggestion: string }[];
  totalCount: number;
  zombieCount: number;
  mergedNotDeletedCount: number;
  hasMainBranch: boolean;
  score: number;
}

const Projects: React.FC = () => {
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<any[]>([]);
  const [healthReports, setHealthReports] = useState<Map<number, HealthReport>>(new Map());
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [scanning, setScanning] = useState(false);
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

  // 从 electron-store 恢复上次扫描结果
  const loadCachedReports = useCallback(async () => {
    try {
      const cached = await window.electronAPI?.storeGet('health-reports') as Record<number, HealthReport>;
      if (cached) {
        setHealthReports(objectToMap(cached));
      }
    } catch { /* ignore */ }
  }, []);

  // 持久化扫描结果到 electron-store
  const persistReports = useCallback(async (reports: Map<number, HealthReport>) => {
    try {
      await window.electronAPI?.storeSet('health-reports', mapToObject(reports));
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    loadProjects();
    loadCachedReports();
  }, [loadProjects, loadCachedReports]);

  // 扫描全部项目健康状态
  const handleScanAll = async () => {
    if (projects.length === 0) {
      message.warning('请先添加项目');
      return;
    }

    const hide = message.loading('正在扫描全部项目健康状态...', 0);
    setScanning(true);

    try {
      const api = window.electronAPI;
      if (!api) return;

      const projectInfos = projects.map(p => ({ id: p.id, path: p.path, name: p.name }));
      const reports = await api.healthScanAll(projectInfos) as HealthReport[];

      const newReports = new Map<number, HealthReport>();
      for (const report of reports) {
        newReports.set(report.projectId, report);
      }
      setHealthReports(newReports);
      persistReports(newReports);
      message.success(`扫描完成，共检查 ${reports.length} 个项目`);
    } catch (err: any) {
      console.error('健康扫描失败:', err);
      message.error(`扫描失败: ${err?.message || ''}`);
    } finally {
      hide();
      setScanning(false);
    }
  };

  // 单个项目重新扫描
  const handleRescan = async (projectId: number) => {
    const project = projects.find(p => p.id === projectId);
    if (!project) return;

    const hide = message.loading('正在重新扫描...', 0);

    try {
      const api = window.electronAPI;
      if (!api) return;

      const reports = await api.healthScanAll([{ id: project.id, path: project.path, name: project.name }]) as HealthReport[];
      if (reports.length > 0) {
        setHealthReports(prev => {
          const next = new Map(prev);
          next.set(projectId, reports[0]);
          persistReports(next);
          return next;
        });
        message.success('扫描完成');
      }
    } catch (err: any) {
      console.error('重新扫描失败:', err);
      message.error(`扫描失败: ${err?.message || ''}`);
    } finally {
      hide();
    }
  };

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
          setHealthReports(prev => {
            const next = new Map(prev);
            next.delete(project.id);
            persistReports(next);
            return next;
          });
          if (selectedProjectId === project.id) {
            setSelectedProjectId(null);
          }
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

  // 选中项目
  const handleSelect = (projectId: number) => {
    setSelectedProjectId(prev => prev === projectId ? null : projectId);
  };

  const selectedProject = projects.find(p => p.id === selectedProjectId);

  return (
    <div style={{ padding: '28px 32px', overflow: 'auto', height: '100%' }}>
      {/* 顶部操作栏 */}
      <div style={{ marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 700, margin: 0, marginBottom: '4px' }}>项目管理</h1>
          <p style={{ fontSize: '14px', color: 'var(--color-text-secondary)', margin: 0 }}>
            管理所有 Git 项目，查看项目健康状态
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <Button
            icon={<ScanOutlined />}
            onClick={handleScanAll}
            loading={scanning}
            disabled={projects.length === 0}
          >
            扫描全部
          </Button>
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
              marginBottom: selectedProjectId ? '24px' : '0',
            }}
          >
            {projects.map(project => (
              <ProjectCard
                key={project.id}
                project={project}
                healthReport={healthReports.get(project.id)}
                isSelected={selectedProjectId === project.id}
                onClick={() => handleSelect(project.id)}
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

          {/* 选中项目展开健康面板 */}
          {selectedProjectId && selectedProject && (
            <ProjectHealthPanel
              project={selectedProject}
              healthReport={healthReports.get(selectedProjectId) || null}
              onClose={() => setSelectedProjectId(null)}
              onRescan={handleRescan}
            />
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
