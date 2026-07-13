import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  Input,
  Button,
  Empty,
  Spin,
  Card,
  message,
  Modal,
  Form,
  Space,
  Tooltip,
  Popconfirm,
  Checkbox,
} from 'antd';
import {
  PlusOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  SearchOutlined,
  ImportOutlined,
  ExportOutlined,
  PushpinOutlined,
  PushpinFilled,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import 'dayjs/locale/zh-cn';

dayjs.extend(relativeTime);
dayjs.locale('zh-cn');

const { TextArea } = Input;

interface SnippetRow {
  id: string;
  title: string;
  content: string;
  category: string;
  pinned: number;
  copy_count: number;
  created_at: string;
  updated_at: string;
  last_used_at: string;
}

const Snippets: React.FC = () => {
  const [snippets, setSnippets] = useState<SnippetRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchText, setSearchText] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSnippet, setEditingSnippet] = useState<SnippetRow | null>(null);
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchDeleting, setBatchDeleting] = useState(false);

  const loadSnippets = useCallback(async () => {
    try {
      setLoading(true);
      const api = window.electronAPI;
      if (!api) return;
      const data = await api.snippetList();
      setSnippets(data);
    } catch (err) {
      console.error('加载片段失败:', err);
      message.error('加载片段失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSnippets();
  }, [loadSnippets]);

  const filteredSnippets = useMemo(() => {
    if (!searchText.trim()) return snippets;
    const q = searchText.toLowerCase();
    return snippets.filter((s) => s.content.toLowerCase().includes(q));
  }, [snippets, searchText]);

  const handleOpenModal = (snippet?: SnippetRow) => {
    if (snippet) {
      setEditingSnippet(snippet);
      form.setFieldsValue({ content: snippet.content });
    } else {
      setEditingSnippet(null);
      form.setFieldsValue({ content: '' });
    }
    setModalOpen(true);
  };

  const handleCloseModal = () => {
    setModalOpen(false);
    setEditingSnippet(null);
    form.resetFields();
  };

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      const api = window.electronAPI;
      if (!api) return;

      if (editingSnippet) {
        await api.snippetUpdate(editingSnippet.id, '', values.content.trim(), '');
        message.success('片段已更新');
      } else {
        const id = await api.snippetGenerateId();
        await api.snippetAdd(id, '', values.content.trim(), '');
        message.success('片段已添加');
      }
      handleCloseModal();
      await loadSnippets();
    } catch (err) {
      console.error('保存片段失败:', err);
      message.error('保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const api = window.electronAPI;
      if (!api) return;
      await api.snippetDelete(id);
      message.success('片段已删除');
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      await loadSnippets();
    } catch (err) {
      console.error('删除片段失败:', err);
      message.error('删除失败');
    }
  };

  const handleCopy = async (snippet: SnippetRow) => {
    try {
      await navigator.clipboard.writeText(snippet.content);
      message.success('已复制到剪贴板');
      const api = window.electronAPI;
      if (api) {
        await api.snippetIncrementCopy(snippet.id);
        setSnippets((prev) =>
          prev.map((s) =>
            s.id === snippet.id
              ? { ...s, copy_count: s.copy_count + 1, last_used_at: new Date().toISOString() }
              : s
          )
        );
      }
    } catch (err) {
      console.error('复制失败:', err);
      message.error('复制失败');
    }
  };

  const handleTogglePin = async (snippet: SnippetRow, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const api = window.electronAPI;
      if (!api) return;
      await api.snippetTogglePin(snippet.id);
      await loadSnippets();
    } catch (err) {
      console.error('置顶操作失败:', err);
      message.error('操作失败');
    }
  };

  const handleExport = async () => {
    try {
      setExporting(true);
      const api = window.electronAPI;
      if (!api) return;
      const result = await api.snippetExport();
      if (result.success) {
        message.success(`已导出 ${result.count} 个片段`);
      }
    } catch (err) {
      console.error('导出失败:', err);
      message.error('导出失败');
    } finally {
      setExporting(false);
    }
  };

  const handleImport = async () => {
    try {
      setImporting(true);
      const api = window.electronAPI;
      if (!api) return;
      const result = await api.snippetImport();
      if (result.success) {
        message.success(`已导入 ${result.count} 个片段`);
        await loadSnippets();
      }
    } catch (err) {
      console.error('导入失败:', err);
      message.error('导入失败');
    } finally {
      setImporting(false);
    }
  };

  const handleBatchDelete = async () => {
    if (selectedIds.size === 0) return;
    try {
      setBatchDeleting(true);
      const api = window.electronAPI;
      if (!api) return;
      const ids = Array.from(selectedIds);
      await api.snippetBatchDelete(ids);
      message.success(`已删除 ${ids.length} 个片段`);
      setSelectedIds(new Set());
      await loadSnippets();
    } catch (err) {
      console.error('批量删除失败:', err);
      message.error('批量删除失败');
    } finally {
      setBatchDeleting(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredSnippets.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredSnippets.map((s) => s.id)));
    }
  };

  const formatTime = (dateStr: string) => {
    const d = dayjs(dateStr);
    const now = dayjs();
    if (now.diff(d, 'day') < 7) return d.fromNow();
    return d.format('MM-DD HH:mm');
  };

  return (
    <div style={{ padding: '28px 32px', overflow: 'hidden', height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* 顶部标题栏 */}
      <div style={{ marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexShrink: 0 }}>
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 700, margin: 0, marginBottom: '4px' }}>文字片段</h1>
          <p style={{ fontSize: '14px', color: 'var(--color-text-secondary)', margin: 0 }}>
            管理您的所有文字片段，支持搜索和批量操作
          </p>
        </div>
        <Space>
          <Button icon={<ImportOutlined />} onClick={handleImport} loading={importing}>
            导入
          </Button>
          <Button icon={<ExportOutlined />} onClick={handleExport} loading={exporting}>
            导出
          </Button>
          <Button
            danger
            icon={<DeleteOutlined />}
            disabled={selectedIds.size === 0}
            loading={batchDeleting}
            onClick={() => {
              Modal.confirm({
                title: `确定删除选中的 ${selectedIds.size} 个片段？`,
                content: '删除后无法恢复。',
                okText: '删除',
                okType: 'danger',
                cancelText: '取消',
                onOk: handleBatchDelete,
              });
            }}
          >
            删除 ({selectedIds.size})
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => handleOpenModal()}>
            新建片段
          </Button>
        </Space>
      </div>

      {/* 搜索栏 */}
      <Card
        style={{ borderRadius: '10px', border: '1px solid var(--color-border)', marginBottom: '16px' }}
        styles={{ body: { padding: '12px 16px' } }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <Checkbox
            checked={selectedIds.size === filteredSnippets.length && filteredSnippets.length > 0}
            indeterminate={selectedIds.size > 0 && selectedIds.size < filteredSnippets.length}
            onChange={toggleSelectAll}
          >
            全选（{selectedIds.size}/{filteredSnippets.length}）
          </Checkbox>
          <Input
            placeholder="搜索片段内容..."
            prefix={<SearchOutlined />}
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            allowClear
            style={{ flex: 1, minWidth: 200 }}
          />
        </div>
      </Card>

      {/* 瀑布流内容区 */}
      <div style={{ flex: 1, overflow: 'auto' }}>
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '80px 0' }}>
            <Spin size="large" />
          </div>
        ) : filteredSnippets.length === 0 ? (
          <Empty
            description={searchText ? '未找到匹配的片段' : '暂无片段，点击右上角「新建片段」开始'}
            style={{ padding: '80px 0' }}
          />
        ) : (
          <div style={{ columnCount: 3, columnGap: '16px', paddingBottom: '24px' }}>
            {filteredSnippets.map((snippet) => (
              <div key={snippet.id} style={{ breakInside: 'avoid', marginBottom: '16px', position: 'relative' }}>
                {/* 选择勾选框 */}
                <div
                  style={{ position: 'absolute', top: '12px', left: '12px', zIndex: 2 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <Checkbox
                    checked={selectedIds.has(snippet.id)}
                    onChange={() => toggleSelect(snippet.id)}
                  />
                </div>

                <Card
                  hoverable
                  style={{
                    borderRadius: '10px',
                    border: '1px solid var(--color-border)',
                    background: 'var(--color-bg-secondary)',
                    cursor: 'pointer',
                  }}
                  styles={{ body: { padding: '16px 16px 16px 38px' } }}
                  onClick={() => handleCopy(snippet)}
                >
                  {/* 操作按钮 */}
                  <div
                    style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '10px' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Space size={4}>
                      <Tooltip title={snippet.pinned === 1 ? '取消置顶' : '置顶'}>
                        <Button
                          type="text"
                          size="small"
                          icon={snippet.pinned === 1 ? <PushpinFilled style={{ color: 'var(--color-primary)' }} /> : <PushpinOutlined />}
                          onClick={(e) => handleTogglePin(snippet, e)}
                        />
                      </Tooltip>
                      <Tooltip title="编辑">
                        <Button
                          type="text"
                          size="small"
                          icon={<EditOutlined />}
                          onClick={() => handleOpenModal(snippet)}
                        />
                      </Tooltip>
                      <Tooltip title="删除">
                        <Button
                          type="text"
                          size="small"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={(e) => {
                            e.stopPropagation();
                            Modal.confirm({
                              title: '确定删除这个片段？',
                              content: '删除后无法恢复。',
                              okText: '删除',
                              okType: 'danger',
                              cancelText: '取消',
                              onOk: () => handleDelete(snippet.id),
                            });
                          }}
                        />
                      </Tooltip>
                    </Space>
                  </div>

                  {/* 内容预览 */}
                  <div
                    style={{
                      background: 'var(--color-bg-secondary)',
                      borderRadius: '8px',
                      padding: '12px 14px',
                      marginBottom: '12px',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '13px',
                      color: 'var(--color-text)',
                      lineHeight: 1.6,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      maxHeight: '200px',
                      overflow: 'auto',
                    }}
                  >
                    {snippet.content}
                  </div>

                  {/* 底部信息 */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                    <div style={{ fontSize: '12px', color: 'var(--color-text-tertiary)' }}>
                      <span style={{ marginRight: '12px' }}>
                        <CopyOutlined style={{ marginRight: '4px' }} />
                        使用 {snippet.copy_count} 次
                      </span>
                      <span>更新于 {formatTime(snippet.updated_at)}</span>
                    </div>
                  </div>
                </Card>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 新建/编辑弹窗 */}
      <Modal
        title={editingSnippet ? '编辑片段' : '新建片段'}
        open={modalOpen}
        onCancel={handleCloseModal}
        width={640}
        footer={[
          <Button key="cancel" onClick={handleCloseModal}>
            取消
          </Button>,
          <Button key="save" type="primary" loading={saving} onClick={handleSave}>
            {editingSnippet ? '保存修改' : '添加片段'}
          </Button>,
        ]}
      >
        <Form form={form} layout="vertical" style={{ marginTop: '12px' }}>
          <Form.Item
            label="内容"
            name="content"
            rules={[{ required: true, message: '请输入内容' }]}
          >
            <TextArea
              placeholder="输入片段内容..."
              rows={10}
              style={{ fontFamily: 'var(--font-mono)', fontSize: '14px' }}
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default Snippets;
