import React, { useState } from 'react';
import { Modal, Button, Input, Spin, Empty, Checkbox, message, Tag } from 'antd';
import { FolderOpenOutlined, ScanOutlined, PlusOutlined } from '@ant-design/icons';

interface ScannedProject {
  name: string;
  path: string;
  remoteUrl?: string;
}

interface AddProjectModalProps {
  open: boolean;
  onClose: () => void;
  onAdded: () => void;
}

const AddProjectModal: React.FC<AddProjectModalProps> = ({ open, onClose, onAdded }) => {
  const [dirPath, setDirPath] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState<ScannedProject[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);

  const handleSelectDir = async () => {
    try {
      const path = await window.electronAPI?.dialogOpenDirectory();
      if (path) {
        setDirPath(path);
        handleScan(path);
      }
    } catch (err) {
      message.error('选择目录失败');
    }
  };

  const handleScan = async (path?: string) => {
    const target = path || dirPath;
    if (!target) {
      message.warning('请先选择目录');
      return;
    }
    try {
      setScanning(true);
      setScanned([]);
      setSelected(new Set());
      const result = await window.electronAPI?.gitScanDirectory(target) as ScannedProject[];
      if (!result || result.length === 0) {
        message.info('该目录下未发现 Git 仓库');
        return;
      }
      setScanned(result);
      // 默认全选
      setSelected(new Set(result.map(p => p.path)));
    } catch (err: any) {
      message.error(`扫描失败: ${err?.message || ''}`);
    } finally {
      setScanning(false);
    }
  };

  const handleToggle = (path: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const handleAdd = async () => {
    if (selected.size === 0) {
      message.warning('请至少选择一个项目');
      return;
    }
    try {
      setAdding(true);
      const paths = Array.from(selected);
      let added = 0;
      for (const p of paths) {
        try {
          await window.electronAPI?.gitAddProject(p);
          added++;
        } catch (err) {
          console.error(`添加项目失败: ${p}`, err);
        }
      }
      message.success(`成功添加 ${added} 个项目`);
      handleReset();
      onClose();
      onAdded();
    } catch (err: any) {
      message.error(`添加失败: ${err?.message || ''}`);
    } finally {
      setAdding(false);
    }
  };

  const handleReset = () => {
    setDirPath('');
    setScanned([]);
    setSelected(new Set());
  };

  const handleClose = () => {
    handleReset();
    onClose();
  };

  return (
    <Modal
      open={open}
      onCancel={handleClose}
      title="添加项目"
      width={600}
      footer={[
        <Button key="cancel" onClick={handleClose}>取消</Button>,
        <Button
          key="add"
          type="primary"
          icon={<PlusOutlined />}
          loading={adding}
          disabled={selected.size === 0}
          onClick={handleAdd}
        >
          添加选中的 {selected.size} 个项目
        </Button>,
      ]}
      destroyOnClose
    >
      <div style={{ marginBottom: '16px' }}>
        <div style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '8px' }}>
          选择一个目录，将自动扫描其下的所有 Git 仓库
        </div>
        <Input.Group compact style={{ display: 'flex' }}>
          <Input
            style={{ flex: 1 }}
            placeholder="点击右侧按钮选择目录..."
            value={dirPath}
            readOnly
            prefix={<FolderOpenOutlined style={{ color: 'var(--color-text-tertiary)' }} />}
          />
          <Button icon={<FolderOpenOutlined />} onClick={handleSelectDir}>选择目录</Button>
          <Button icon={<ScanOutlined />} onClick={() => handleScan()} loading={scanning} disabled={!dirPath}>
            重新扫描
          </Button>
        </Input.Group>
      </div>

      <div style={{ maxHeight: '340px', overflow: 'auto' }}>
        {scanning ? (
          <div style={{ textAlign: 'center', padding: '50px 0' }}>
            <Spin size="large" />
            <div style={{ marginTop: '12px', color: 'var(--color-text-secondary)', fontSize: '13px' }}>
              正在扫描目录...
            </div>
          </div>
        ) : scanned.length === 0 ? (
          <Empty description={dirPath ? '点击"重新扫描"查找项目' : '请先选择目录'} style={{ padding: '30px 0' }} />
        ) : (
          <>
            <div style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '10px' }}>
              发现 {scanned.length} 个 Git 仓库:
            </div>
            {scanned.map(proj => (
              <div
                key={proj.path}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '10px 12px',
                  border: '1px solid var(--color-border)',
                  borderRadius: '8px',
                  marginBottom: '8px',
                  cursor: 'pointer',
                  background: selected.has(proj.path) ? 'var(--color-primary-50)' : 'transparent',
                  borderColor: selected.has(proj.path) ? 'var(--color-primary-200)' : 'var(--color-border)',
                  transition: 'all 200ms ease',
                }}
                onClick={() => handleToggle(proj.path)}
              >
                <Checkbox checked={selected.has(proj.path)} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-text)' }}>{proj.name}</div>
                  <div style={{ fontSize: '11px', color: 'var(--color-text-tertiary)', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {proj.path}
                  </div>
                </div>
                {proj.remoteUrl && (
                  <Tag style={{ fontSize: '11px', margin: 0 }}>remote</Tag>
                )}
              </div>
            ))}
          </>
        )}
      </div>
    </Modal>
  );
};

export default AddProjectModal;
