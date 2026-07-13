import React, { useEffect, useState } from 'react';
import { Typography, Spin, Tag, Tooltip } from 'antd';
import { DeleteOutlined, BranchesOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import 'dayjs/locale/zh-cn';

dayjs.extend(relativeTime);
dayjs.locale('zh-cn');

const { Title, Text } = Typography;

interface ProjectCardProps {
  project: { id: number; name: string; path: string; last_sync_time?: string };
  onDoubleClick: () => void;
  onDelete: () => void;
}

const ProjectCard: React.FC<ProjectCardProps> = ({
  project,
  onDoubleClick,
  onDelete,
}) => {
  const [hovered, setHovered] = useState(false);
  const [lastCommitDate, setLastCommitDate] = useState<string>('');
  const [totalCommits, setTotalCommits] = useState<number | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [currentBranch, setCurrentBranch] = useState<string>('');
  const [allBranches, setAllBranches] = useState<string[]>([]);
  const [branchLoading, setBranchLoading] = useState(true);

  // 查询最新提交时间和总提交数
  useEffect(() => {
    let cancelled = false;
    const loadStats = async () => {
      try {
        const api = window.electronAPI;
        if (!api) return;

        const [dateResult, countResult] = await Promise.all([
          api.dbQuery('SELECT MAX(date) as lastDate FROM commits WHERE project_id=?', [project.id]),
          api.dbQuery('SELECT COUNT(*) as count FROM commits WHERE project_id=?', [project.id]),
        ]);

        if (cancelled) return;

        const dates = dateResult as any[] | undefined;
        const counts = countResult as any[] | undefined;
        if (dates && dates.length > 0 && dates[0].lastDate) {
          setLastCommitDate(dayjs(dates[0].lastDate).fromNow());
        }
        if (counts && counts.length > 0) {
          setTotalCommits(counts[0].count);
        }
      } catch (err) {
        console.error(`加载项目 ${project.id} 统计失败:`, err);
      } finally {
        if (!cancelled) {
          setStatsLoading(false);
        }
      }
    };

    loadStats();
    return () => { cancelled = true; };
  }, [project.id]);

  // 查询分支信息
  useEffect(() => {
    let cancelled = false;
    const loadBranches = async () => {
      try {
        const api = window.electronAPI;
        if (!api) return;

        const info = await api.gitGetBranchInfo(project.path);
        if (cancelled) return;
        setCurrentBranch(info.current);
        setAllBranches(info.branches);
      } catch (err) {
        console.error(`加载项目 ${project.id} 分支信息失败:`, err);
      } finally {
        if (!cancelled) {
          setBranchLoading(false);
        }
      }
    };

    loadBranches();
    return () => { cancelled = true; };
  }, [project.id, project.path]);

  const handleDeleteClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onDelete();
  };

  return (
    <div
      onDoubleClick={onDoubleClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        position: 'relative',
        border: '1px solid var(--color-border)',
        borderRadius: '10px',
        padding: '20px',
        cursor: 'pointer',
        transition: 'all 200ms ease',
        background: 'var(--color-bg-secondary)',
        boxShadow: hovered ? 'var(--shadow-lg)' : 'var(--shadow-sm)',
        transform: hovered ? 'translateY(-2px)' : 'translateY(0)',
        minHeight: '200px',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* 删除按钮 - 悬停时显示 */}
      <div
        onClick={handleDeleteClick}
        style={{
          position: 'absolute',
          bottom: '12px',
          right: '12px',
          width: '32px',
          height: '32px',
          borderRadius: '6px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          background: 'var(--color-error)',
          color: '#fff',
          opacity: hovered ? 1 : 0,
          transition: 'opacity 200ms ease',
          zIndex: 2,
        }}
        title="删除项目"
      >
        <DeleteOutlined style={{ fontSize: '14px' }} />
      </div>

      {/* 项目名称 */}
      <Title
        level={5}
        style={{
          margin: 0,
          marginBottom: '8px',
          fontSize: '16px',
          fontWeight: 600,
          color: 'var(--color-text)',
          lineHeight: 1.4,
        }}
      >
        {project.name}
      </Title>

      {/* 路径 */}
      <Text
        type="secondary"
        style={{
          fontSize: '12px',
          color: 'var(--color-text-tertiary)',
          fontFamily: 'var(--font-mono)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          marginBottom: '16px',
          display: 'block',
        }}
        title={project.path}
      >
        {project.path}
      </Text>

      {/* 统计信息 */}
      <div style={{ marginTop: 'auto', fontSize: '12px', color: 'var(--color-text-secondary)' }}>
        {statsLoading ? (
          <Spin size="small" />
        ) : (
          <>
            {!branchLoading && currentBranch && (
              <div style={{ marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                <BranchesOutlined style={{ fontSize: '11px' }} />
                <Tooltip title={allBranches.length > 0 ? `所有分支: ${allBranches.join(', ')}` : ''}>
                  <Tag
                    color="var(--color-primary)"
                    style={{
                      margin: 0,
                      fontSize: '11px',
                      lineHeight: '18px',
                      padding: '0 6px',
                      borderRadius: '4px',
                      maxWidth: '120px',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      border: 'none',
                      background: 'var(--color-primary)',
                      color: '#fff',
                    }}
                  >
                    {currentBranch}
                  </Tag>
                </Tooltip>
                {allBranches.length > 1 && (
                  <span style={{ color: 'var(--color-text-tertiary)', fontSize: '11px' }}>
                    +{allBranches.length - 1}
                  </span>
                )}
              </div>
            )}
            {lastCommitDate && (
              <div style={{ marginBottom: '4px' }}>最近提交: {lastCommitDate}</div>
            )}
            {totalCommits !== null && (
              <div>总提交数: {totalCommits}</div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default ProjectCard;
