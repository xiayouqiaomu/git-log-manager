import React, { useState, useEffect } from 'react';
import { Card, Button, Input, message, Modal, Empty, Switch } from 'antd';
import {
  PlusOutlined,
  DeleteOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';

interface AiConfig {
  enabled: boolean;
  apiKey: string;
  baseURL: string;
  model: string;
}

const Settings: React.FC = () => {
  const [identities, setIdentities] = useState<any[]>([]);
  const [identityModalOpen, setIdentityModalOpen] = useState(false);
  const [newIdentity, setNewIdentity] = useState({ name: '', email: '' });
  const [detecting, setDetecting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const [aiConfig, setAiConfig] = useState<AiConfig>({ enabled: false, apiKey: '', baseURL: '', model: 'gpt-4o-mini' });
  const [savingAi, setSavingAi] = useState(false);

  useEffect(() => {
    loadData();
    loadAiConfig();
  }, [refreshKey]);

  const loadData = async () => {
    try {
      const api = window.electronAPI;
      if (!api) return;
      const ids = await api.dbQuery('SELECT * FROM identities ORDER BY name');
      if (ids) setIdentities(ids as any[]);
    } catch (err) {
      console.error('加载设置失败:', err);
    }
  };

  const loadAiConfig = async () => {
    try {
      const cfg = await window.electronAPI?.aiConfigGet();
      if (cfg) setAiConfig(cfg);
    } catch (err) {
      console.error('加载 AI 配置失败:', err);
    }
  };

  const handleSaveAiConfig = async () => {
    try {
      setSavingAi(true);
      await window.electronAPI?.aiConfigSet(aiConfig);
      message.success('AI 配置已保存');
    } catch {
      message.error('保存失败');
    } finally {
      setSavingAi(false);
    }
  };

  // ============ 身份管理 ============
  const handleAddIdentity = async () => {
    if (!newIdentity.name.trim() || !newIdentity.email.trim()) {
      message.warning('请填写姓名和邮箱');
      return;
    }
    try {
      await window.electronAPI?.dbExecute(
        'INSERT OR IGNORE INTO identities (name, email) VALUES (?, ?)',
        [newIdentity.name.trim(), newIdentity.email.trim()]
      );
      message.success('身份已添加');
      setNewIdentity({ name: '', email: '' });
      setIdentityModalOpen(false);
      setRefreshKey(k => k + 1);
    } catch {
      message.error('添加失败');
    }
  };

  const handleAutoDetect = async () => {
    try {
      setDetecting(true);
      const detected = await window.electronAPI?.identityAutoDetect() as { name: string; email: string }[];
      if (!detected || detected.length === 0) {
        message.info('未检测到 Git 身份，请手动添加');
        return;
      }
      let added = 0;
      for (const id of detected) {
        try {
          await window.electronAPI?.dbExecute(
            'INSERT OR IGNORE INTO identities (name, email) VALUES (?, ?)',
            [id.name, id.email]
          );
          added++;
        } catch {
          // ignore duplicates
        }
      }
      message.success(`检测到 ${detected.length} 个身份，已添加 ${added} 个`);
      setRefreshKey(k => k + 1);
    } catch {
      message.error('自动检测失败');
    } finally {
      setDetecting(false);
    }
  };

  const handleRemoveIdentity = async (id: number) => {
    try {
      await window.electronAPI?.dbExecute('DELETE FROM identities WHERE id = ?', [id]);
      setRefreshKey(k => k + 1);
      message.success('已删除');
    } catch {
      message.error('删除失败');
    }
  };

  return (
    <div style={{ padding: '28px 32px', overflow: 'auto', height: '100%' }}>
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: '22px', fontWeight: 700, margin: 0, marginBottom: '4px' }}>系统设置</h1>
        <p style={{ fontSize: '14px', color: 'var(--color-text-secondary)', margin: 0 }}>
          管理 Git 身份与 AI 周报配置
        </p>
      </div>

      {/* Identity Management */}
      <Card
        title="身份管理"
        style={{ marginBottom: '20px', borderRadius: '10px', border: '1px solid var(--color-border)' }}
        extra={
          <Button size="small" icon={<ThunderboltOutlined />} loading={detecting} onClick={handleAutoDetect}>
            自动检测
          </Button>
        }
      >
        <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '16px' }}>
          识别为"本人"的 Git 身份，用于筛选和统计
        </p>
        {identities.length === 0 ? (
          <Empty description="暂无身份，点击下方添加或自动检测" style={{ padding: '20px 0' }} />
        ) : (
          identities.map((identity) => (
            <div
              key={identity.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '8px 12px',
                background: 'var(--color-bg-secondary)',
                borderRadius: '6px',
                marginBottom: '6px',
              }}
            >
              <div
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  background: 'var(--color-primary-100)',
                  color: 'var(--color-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                {identity.name?.charAt(0) || '?'}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-text)' }}>{identity.name}</div>
                <div style={{ fontSize: '12px', color: 'var(--color-text-tertiary)', fontFamily: 'var(--font-mono)' }}>{identity.email}</div>
              </div>
              <Button
                type="text"
                icon={<DeleteOutlined />}
                danger
                size="small"
                onClick={() => handleRemoveIdentity(identity.id)}
              />
            </div>
          ))
        )}
        <Button
          type="dashed"
          icon={<PlusOutlined />}
          onClick={() => setIdentityModalOpen(true)}
          style={{ width: '100%', marginTop: '8px' }}
        >
          添加身份
        </Button>
      </Card>

      {/* AI 周报增强 */}
      <Card
        title="AI 周报增强"
        style={{ marginBottom: '20px', borderRadius: '10px', border: '1px solid var(--color-border)' }}
      >
        <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '16px' }}>
          AI 仅用于周报归纳润色，commit 列表仍本地规则提取；未启用时自动用规则算法生成
        </p>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
          <Switch checked={aiConfig.enabled} onChange={v => setAiConfig({ ...aiConfig, enabled: v })} />
          <span style={{ fontSize: '13px', color: 'var(--color-text)' }}>启用 AI 增强</span>
        </div>
        <div style={{ marginBottom: '12px' }}>
          <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: '6px' }}>API Key</div>
          <Input.Password
            value={aiConfig.apiKey}
            onChange={e => setAiConfig({ ...aiConfig, apiKey: e.target.value })}
            placeholder="sk-..."
          />
        </div>
        <div style={{ marginBottom: '12px' }}>
          <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: '6px' }}>Base URL（可选，留空用官方）</div>
          <Input
            value={aiConfig.baseURL}
            onChange={e => setAiConfig({ ...aiConfig, baseURL: e.target.value })}
            placeholder="https://api.openai.com/v1"
          />
        </div>
        <div style={{ marginBottom: '16px' }}>
          <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: '6px' }}>模型</div>
          <Input
            value={aiConfig.model}
            onChange={e => setAiConfig({ ...aiConfig, model: e.target.value })}
            placeholder="gpt-4o-mini"
          />
        </div>
        <Button type="primary" loading={savingAi} onClick={handleSaveAiConfig}>保存</Button>
      </Card>

      {/* Add Identity Modal */}
      <Modal
        open={identityModalOpen}
        onCancel={() => { setIdentityModalOpen(false); setNewIdentity({ name: '', email: '' }); }}
        onOk={handleAddIdentity}
        title="添加身份"
        okText="添加"
        cancelText="取消"
        width={420}
      >
        <div style={{ marginBottom: '16px' }}>
          <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: '6px' }}>姓名</div>
          <Input
            placeholder="如: 张三"
            value={newIdentity.name}
            onChange={e => setNewIdentity({ ...newIdentity, name: e.target.value })}
          />
        </div>
        <div>
          <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: '6px' }}>邮箱</div>
          <Input
            placeholder="如: zhangsan@example.com"
            value={newIdentity.email}
            onChange={e => setNewIdentity({ ...newIdentity, email: e.target.value })}
          />
        </div>
        <div style={{ marginTop: '12px', fontSize: '12px', color: 'var(--color-text-tertiary)' }}>
          提示: 需与 Git 提交记录中的 author 完全一致才能正确识别为"本人"
        </div>
      </Modal>
    </div>
  );
};

export default Settings;
