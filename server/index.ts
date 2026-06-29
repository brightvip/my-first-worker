interface Env {
	USERS_KV: KVNamespace;
	FILES_BUCKET: R2Bucket;
	AI: {
		run(model: string, input: Record<string, unknown>): Promise<any>;
	};
}

// 简单的密码哈希函数（生产环境建议使用 bcrypt）
async function hashPassword(password: string): Promise<string> {
	const encoder = new TextEncoder();
	const data = encoder.encode(password + 'salt-for-security');
	const hash = await crypto.subtle.digest('SHA-256', data);
	return Array.from(new Uint8Array(hash))
		.map(b => b.toString(16).padStart(2, '0'))
		.join('');
}

// 生成简单的 token
function generateToken(): string {
	return crypto.randomUUID();
}

// 格式化文件大小
function formatFileSize(bytes: number): string {
	if (bytes === 0) return '0 B';
	const k = 1024;
	const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
	const i = Math.floor(Math.log(bytes) / Math.log(k));
	return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

export default {
	async fetch(request: Request, env: Env) {
		const url = new URL(request.url);
		const pathname = url.pathname;

		// 处理 CORS
		const corsHeaders = {
			'Access-Control-Allow-Origin': '*',
			'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
			'Access-Control-Allow-Headers': 'Content-Type, Authorization',
		};

		if (request.method === 'OPTIONS') {
			return new Response(null, { headers: corsHeaders });
		}

		const usersKv = (env as any).USERS_KV as KVNamespace | undefined;
		const filesBucket = (env as any).FILES_BUCKET as R2Bucket | undefined;
		const aiBinding = (env as any).AI as { run(model: string, input: Record<string, unknown>): Promise<any> } | undefined;

		try {
			if (pathname === '/api/register' || pathname === '/api/login' || pathname === '/api/verify') {
				if (!usersKv) {
					return Response.json(
						{ error: 'KV 绑定未配置，登录相关功能不可用。请在 Cloudflare 中配置 USERS_KV。' },
						{ status: 503, headers: corsHeaders }
					);
				}
			}

			if (pathname === '/api/files' || pathname.startsWith('/api/upload')) {
				if (!usersKv || !filesBucket) {
					return Response.json(
						{ error: 'KV/R2 绑定未配置，文件功能不可用。请在 Cloudflare 中配置 USERS_KV 和 FILES_BUCKET。' },
						{ status: 503, headers: corsHeaders }
					);
				}
			}

			if (pathname === '/api/ai/chat') {
				if (!usersKv || !aiBinding) {
					return Response.json(
						{ error: 'KV/AI 绑定未配置，AI 功能不可用。请在 Cloudflare 中配置 USERS_KV 和 AI。' },
						{ status: 503, headers: corsHeaders }
					);
				}
			}

			// 用户注册
			if (pathname === '/api/register' && request.method === 'POST') {
				const body = await request.json() as { username?: string; password?: string };
				const { username, password } = body;

				if (!username || !password) {
					return Response.json(
						{ error: '用户名和密码不能为空' },
						{ status: 400, headers: corsHeaders }
					);
				}

				// 检查用户是否已存在
				const existingUser = await usersKv!.get(`user:${username}`);
				if (existingUser) {
					return Response.json(
						{ error: '用户名已存在' },
						{ status: 409, headers: corsHeaders }
					);
				}

				// 哈希密码并保存用户
				const hashedPassword = await hashPassword(password);
				const userData = {
					username,
					password: hashedPassword,
					createdAt: new Date().toISOString(),
				};

				await usersKv!.put(`user:${username}`, JSON.stringify(userData));

				return Response.json(
					{ message: '注册成功', username },
					{ status: 201, headers: corsHeaders }
				);
			}

			// 用户登录
			if (pathname === '/api/login' && request.method === 'POST') {
				const body = await request.json() as { username?: string; password?: string };
				const { username, password } = body;

				if (!username || !password) {
					return Response.json(
						{ error: '用户名和密码不能为空' },
						{ status: 400, headers: corsHeaders }
					);
				}

				// 查找用户
				const userDataStr = await usersKv!.get(`user:${username}`);
				if (!userDataStr) {
					return Response.json(
						{ error: '用户名或密码错误' },
						{ status: 401, headers: corsHeaders }
					);
				}

				const userData = JSON.parse(userDataStr);
				const hashedPassword = await hashPassword(password);

				if (userData.password !== hashedPassword) {
					return Response.json(
						{ error: '用户名或密码错误' },
						{ status: 401, headers: corsHeaders }
					);
				}

				// 生成 token
				const token = generateToken();
				await usersKv!.put(`token:${token}`, username, { expirationTtl: 86400 }); // 24小时过期

				return Response.json(
					{ message: '登录成功', username, token },
					{ status: 200, headers: corsHeaders }
				);
			}

			// 验证 token
			if (pathname === '/api/verify' && request.method === 'GET') {
				const authHeader = request.headers.get('Authorization');
				if (!authHeader || !authHeader.startsWith('Bearer ')) {
					return Response.json(
						{ error: '未授权' },
						{ status: 401, headers: corsHeaders }
					);
				}

				const token = authHeader.split(' ')[1];
				const username = await env.USERS_KV.get(`token:${token}`);

				if (!username) {
					return Response.json(
						{ error: 'Token 无效或已过期' },
						{ status: 401, headers: corsHeaders }
					);
				}

				return Response.json(
					{ valid: true, username },
					{ status: 200, headers: corsHeaders }
				);
			}

			// 获取用户文件列表
			if (pathname === '/api/files' && request.method === 'GET') {
				const authHeader = request.headers.get('Authorization');
				if (!authHeader || !authHeader.startsWith('Bearer ')) {
					return Response.json(
						{ error: '未授权' },
						{ status: 401, headers: corsHeaders }
					);
				}

				const token = authHeader.split(' ')[1];
				const username = await env.USERS_KV.get(`token:${token}`);

				if (!username) {
					return Response.json(
						{ error: 'Token 无效或已过期' },
						{ status: 401, headers: corsHeaders }
					);
				}

				// 列出用户的所有文件
				const fileList: Array<{ key: string; size: number; uploaded: string }> = [];
				let totalSize = 0;
				let cursor: string | undefined;

				do {
					const listed = await filesBucket!.list({
						prefix: `${username}/`,
						cursor,
					});

					for (const object of listed.objects) {
						// 尝试从 metadata 中获取原始文件名
						let displayName = object.key.replace(`${username}/`, '');
						
						try {
							const fileObject = await filesBucket!.get(object.key);
							if (fileObject && fileObject.customMetadata?.originalName) {
								displayName = fileObject.customMetadata.originalName;
							}
						} catch (error) {
							console.error('Failed to get metadata for', object.key, error);
						}

						fileList.push({
							key: displayName,
							size: object.size,
							uploaded: object.uploaded.toISOString(),
						});
						totalSize += object.size;
					}

					cursor = listed.truncated ? listed.cursor : undefined;
				} while (cursor);

				return Response.json(
					{
						files: fileList,
						totalSize,
						totalSizeFormatted: formatFileSize(totalSize),
						// Cloudflare R2 免费套餐配额：10GB/月
						quota: {
							used: totalSize,
							usedFormatted: formatFileSize(totalSize),
							total: 10 * 1024 * 1024 * 1024, // 10GB
							totalFormatted: '10 GB',
							remaining: 10 * 1024 * 1024 * 1024 - totalSize,
							remainingFormatted: formatFileSize(10 * 1024 * 1024 * 1024 - totalSize),
							percentage: Math.round((totalSize / (10 * 1024 * 1024 * 1024)) * 100),
						},
					},
					{ status: 200, headers: corsHeaders }
				);
			}

			if (pathname === '/api/ai/chat' && request.method === 'POST') {
				const authHeader = request.headers.get('Authorization');
				if (!authHeader || !authHeader.startsWith('Bearer ')) {
					return Response.json({ error: '未授权' }, { status: 401, headers: corsHeaders });
				}

				const token = authHeader.split(' ')[1];
				const username = await env.USERS_KV.get(`token:${token}`);
				if (!username) return Response.json({ error: 'Token 无效或已过期' }, { status: 401, headers: corsHeaders });

				const body = await request.json().catch(() => ({}));
				const { messages } = body as { messages?: any };
				if (!messages) return Response.json({ error: '缺少 messages 字段' }, { status: 400, headers: corsHeaders });

				const cfAiModel = (env as any).CF_AI_MODEL || '@cf/google/gemma-4-26b-a4b-it';
				if (!env.AI) {
					return Response.json({ error: 'Cloudflare Workers AI 未配置' }, { status: 500, headers: corsHeaders });
				}

				try {
					// 1. 定义一个函数，将各种格式的消息统一转换为 Workers AI 需要的标准 messages 数组
					const normalizeMessages = (msgs: any) => {
						if (!Array.isArray(msgs)) {
							return [{ role: 'user', content: String(msgs) }];
						}
						
						return msgs.map((message: any) => {
							// 处理纯字符串
							if (typeof message === 'string') {
								return { role: 'user', content: message };
							}
							// 处理对象格式
							if (message && typeof message === 'object') {
								let content = '';
								if (typeof message.text === 'string') {
									content = message.text;
								} else if (typeof message.content === 'string') {
									content = message.content;
								} else if (Array.isArray(message.content)) {
									// 处理多模态等数组格式的 content
									content = message.content
										.map((item: any) => (typeof item === 'string' ? item : item?.text || ''))
										.join('');
								}
								
								// 必须保留原始的 role（如 system, user, assistant），如果没有则默认为 user
								return { 
									role: message.role || 'user', 
									content 
								};
							}
							return { role: 'user', content: '' };
						}).filter((msg: any) => msg.content.trim() !== ''); // 过滤掉空消息
					};

					// 2. 调用标准化函数
					const validMessages = normalizeMessages(messages);

					// 3. 使用标准的 messages 数组进行调用，而不是 prompt
					const aiResponse = await aiBinding!.run(
						cfAiModel, 
						{ 
							messages: validMessages
						}
					);

					// 4. 提取 AI 的回复
					const reply = typeof aiResponse?.response === 'string'
						? aiResponse.response
						: typeof aiResponse?.result === 'string'
							? aiResponse.result
							: typeof aiResponse?.output_text === 'string'
								? aiResponse.output_text
								: JSON.stringify(aiResponse);

					return Response.json({
						result: { reply },
						enabled: true,
						model: cfAiModel,
					}, { status: 200, headers: corsHeaders });

				} catch (err: any) {
					console.error('AI proxy error', err);
					return Response.json({ 
						error: '调用 Workers AI 服务失败', 
						details: err?.message || String(err) 
					}, { status: 502, headers: corsHeaders });
				}
			}

			// 初始化分片上传
			if (pathname === '/api/upload/init' && request.method === 'POST') {
				const authHeader = request.headers.get('Authorization');
				if (!authHeader || !authHeader.startsWith('Bearer ')) {
					return Response.json(
						{ error: '未授权' },
						{ status: 401, headers: corsHeaders }
					);
				}

				const token = authHeader.split(' ')[1];
				const username = await env.USERS_KV.get(`token:${token}`);

				if (!username) {
					return Response.json(
						{ error: 'Token 无效或已过期' },
						{ status: 401, headers: corsHeaders }
					);
				}

				const body = await request.json() as { fileName?: string; fileSize?: number; totalChunks?: number };
				const { fileName, fileSize, totalChunks } = body;

				if (!fileName || !fileSize || !totalChunks) {
					return Response.json(
						{ error: '缺少必要参数' },
						{ status: 400, headers: corsHeaders }
					);
				}

				// 生成唯一上传 ID
				const uploadId = `${Date.now()}_${Math.random().toString(36).substring(7)}`;
				const uploadKey = `uploads/${username}/${uploadId}`;

				// 保存上传元数据到 KV
				const uploadMeta = {
					uploadId,
					fileName,
					fileSize,
					totalChunks,
					uploadedChunks: [],
					createdAt: new Date().toISOString(),
					username,
				};

				await env.USERS_KV.put(uploadKey, JSON.stringify(uploadMeta), { expirationTtl: 86400 }); // 24小时过期

				return Response.json(
					{
						uploadId,
						uploadKey,
						message: '初始化成功',
					},
					{ status: 200, headers: corsHeaders }
				);
			}

			// 上传分片
			if (pathname === '/api/upload/chunk' && request.method === 'POST') {
				const authHeader = request.headers.get('Authorization');
				if (!authHeader || !authHeader.startsWith('Bearer ')) {
					return Response.json(
						{ error: '未授权' },
						{ status: 401, headers: corsHeaders }
					);
				}

				const token = authHeader.split(' ')[1];
				const username = await env.USERS_KV.get(`token:${token}`);

				if (!username) {
					return Response.json(
						{ error: 'Token 无效或已过期' },
						{ status: 401, headers: corsHeaders }
					);
				}

				const formData = await request.formData();
				const chunk = formData.get('chunk') as File | null;
				const uploadId = formData.get('uploadId') as string | null;
				const chunkIndex = parseInt(formData.get('chunkIndex') as string);

				if (!chunk || !uploadId || isNaN(chunkIndex)) {
					return Response.json(
						{ error: '缺少必要参数' },
						{ status: 400, headers: corsHeaders }
					);
				}

				// 获取上传元数据
				const uploadKey = `uploads/${username}/${uploadId}`;
				const uploadMetaStr = await env.USERS_KV.get(uploadKey);

				if (!uploadMetaStr) {
					return Response.json(
						{ error: '上传会话不存在或已过期' },
						{ status: 404, headers: corsHeaders }
					);
				}

				const uploadMeta = JSON.parse(uploadMetaStr);

				// 上传分片到 R2
				const chunkKey = `${uploadKey}/chunk_${chunkIndex.toString().padStart(5, '0')}`;
				await env.FILES_BUCKET.put(chunkKey, chunk.stream());

				// 更新元数据
				if (!uploadMeta.uploadedChunks.includes(chunkIndex)) {
					uploadMeta.uploadedChunks.push(chunkIndex);
					uploadMeta.uploadedChunks.sort((a: number, b: number) => a - b);
					await env.USERS_KV.put(uploadKey, JSON.stringify(uploadMeta), { expirationTtl: 86400 });
				}

				return Response.json(
					{
						message: '分片上传成功',
						chunkIndex,
						uploadedChunks: uploadMeta.uploadedChunks.length,
						totalChunks: uploadMeta.totalChunks,
					},
					{ status: 200, headers: corsHeaders }
				);
			}

			// 完成分片上传
			if (pathname === '/api/upload/complete' && request.method === 'POST') {
				const authHeader = request.headers.get('Authorization');
				if (!authHeader || !authHeader.startsWith('Bearer ')) {
					return Response.json(
						{ error: '未授权' },
						{ status: 401, headers: corsHeaders }
					);
				}

				const token = authHeader.split(' ')[1];
				const username = await env.USERS_KV.get(`token:${token}`);

				if (!username) {
					return Response.json(
						{ error: 'Token 无效或已过期' },
						{ status: 401, headers: corsHeaders }
					);
				}

				const body = await request.json() as { uploadId?: string };
				const { uploadId } = body;

				if (!uploadId) {
					return Response.json(
						{ error: '缺少 uploadId' },
						{ status: 400, headers: corsHeaders }
					);
				}

				// 获取上传元数据
				const uploadKey = `uploads/${username}/${uploadId}`;
				const uploadMetaStr = await env.USERS_KV.get(uploadKey);

				if (!uploadMetaStr) {
					return Response.json(
						{ error: '上传会话不存在或已过期' },
						{ status: 404, headers: corsHeaders }
					);
				}

				const uploadMeta = JSON.parse(uploadMetaStr);

				// 验证所有分片已上传
				if (uploadMeta.uploadedChunks.length !== uploadMeta.totalChunks) {
					return Response.json(
						{
							error: '分片未全部上传',
							uploaded: uploadMeta.uploadedChunks.length,
							total: uploadMeta.totalChunks,
						},
						{ status: 400, headers: corsHeaders }
					);
				}

				// 使用原始文件名
				const finalKey = `${username}/${uploadMeta.fileName}`;

				// 读取所有分片并合并
				const chunks: ArrayBuffer[] = [];
				for (let i = 0; i < uploadMeta.totalChunks; i++) {
					const chunkKey = `${uploadKey}/chunk_${i.toString().padStart(5, '0')}`;
					const chunk = await env.FILES_BUCKET.get(chunkKey);
					if (chunk) {
						const arrayBuffer = await chunk.arrayBuffer();
						chunks.push(arrayBuffer);
					}
				}

				// 合并分片
				const totalSize = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
				const mergedBuffer = new ArrayBuffer(totalSize);
				const mergedView = new Uint8Array(mergedBuffer);
				let offset = 0;
				for (const chunk of chunks) {
					mergedView.set(new Uint8Array(chunk), offset);
					offset += chunk.byteLength;
				}

				// 上传合并后的文件到 R2（如果已存在会自动覆盖）
				await env.FILES_BUCKET.put(finalKey, mergedBuffer, {
					httpMetadata: {
						contentType: 'application/octet-stream',
					},
					customMetadata: {
						originalName: uploadMeta.fileName,
						uploadedBy: username,
						uploadedAt: new Date().toISOString(),
						isMerged: 'true',
					},
				});

				// 清理临时分片
				for (let i = 0; i < uploadMeta.totalChunks; i++) {
					const chunkKey = `${uploadKey}/chunk_${i.toString().padStart(5, '0')}`;
					await env.FILES_BUCKET.delete(chunkKey);
				}

				// 删除上传元数据
				await env.USERS_KV.delete(uploadKey);

				return Response.json(
					{
						message: '文件合并成功',
						fileName: uploadMeta.fileName,
						size: uploadMeta.fileSize,
						sizeFormatted: formatFileSize(uploadMeta.fileSize),
					},
					{ status: 201, headers: corsHeaders }
				);
			}

			// 清理失败的分片上传
			if (pathname === '/api/upload/cleanup' && request.method === 'DELETE') {
				const authHeader = request.headers.get('Authorization');
				if (!authHeader || !authHeader.startsWith('Bearer ')) {
					return Response.json(
						{ error: '未授权' },
						{ status: 401, headers: corsHeaders }
					);
				}

				const token = authHeader.split(' ')[1];
				const username = await env.USERS_KV.get(`token:${token}`);

				if (!username) {
					return Response.json(
						{ error: 'Token 无效或已过期' },
						{ status: 401, headers: corsHeaders }
					);
				}

				const body = await request.json() as { uploadId?: string };
				const { uploadId } = body;

				if (!uploadId) {
					return Response.json(
						{ error: '缺少 uploadId' },
						{ status: 400, headers: corsHeaders }
					);
				}

				try {
					const uploadKey = `upload:${username}:${uploadId}`;
					const uploadMetaStr = await env.USERS_KV.get(uploadKey);

					if (uploadMetaStr) {
						const uploadMeta = JSON.parse(uploadMetaStr);
						
						// 删除所有分片
						for (let i = 0; i < uploadMeta.totalChunks; i++) {
							const chunkKey = `${uploadKey}/chunk_${i.toString().padStart(5, '0')}`;
							await env.FILES_BUCKET.delete(chunkKey);
						}

						// 删除元数据
						await env.USERS_KV.delete(uploadKey);
					}

					return Response.json(
						{ message: '分片清理成功' },
						{ status: 200, headers: corsHeaders }
					);
				} catch (error) {
					console.error('清理分片失败:', error);
					return Response.json(
						{ error: '清理失败' },
						{ status: 500, headers: corsHeaders }
					);
				}
			}

			// 上传文件
			if (pathname === '/api/upload' && request.method === 'POST') {
				const authHeader = request.headers.get('Authorization');
				if (!authHeader || !authHeader.startsWith('Bearer ')) {
					return Response.json(
						{ error: '未授权' },
						{ status: 401, headers: corsHeaders }
					);
				}

				const token = authHeader.split(' ')[1];
				const username = await env.USERS_KV.get(`token:${token}`);

				if (!username) {
					return Response.json(
						{ error: 'Token 无效或已过期' },
						{ status: 401, headers: corsHeaders }
					);
				}

				const formData = await request.formData();
				const file = formData.get('file') as File | null;

				if (!file) {
					return Response.json(
						{ error: '没有选择文件' },
						{ status: 400, headers: corsHeaders }
					);
				}

				// 检查文件大小（限制 100MB）
				const maxSize = 100 * 1024 * 1024; // 100MB
				if (file.size > maxSize) {
					return Response.json(
						{ error: '文件大小不能超过 100MB' },
						{ status: 400, headers: corsHeaders }
					);
				}

				// 使用原始文件名（如果已存在会自动覆盖）
				const key = `${username}/${file.name}`;

				// 上传到 R2
				await env.FILES_BUCKET.put(key, file.stream(), {
					httpMetadata: {
						contentType: file.type,
					},
					customMetadata: {
						originalName: file.name,
						uploadedBy: username,
						uploadedAt: new Date().toISOString(),
					},
				});

				return Response.json(
					{
						message: '上传成功',
						fileName: file.name,
						size: file.size,
						sizeFormatted: formatFileSize(file.size),
					},
					{ status: 201, headers: corsHeaders }
				);
			}

			// 下载文件
			if (pathname.startsWith('/api/download/') && request.method === 'GET') {
				const authHeader = request.headers.get('Authorization');
				if (!authHeader || !authHeader.startsWith('Bearer ')) {
					return Response.json(
						{ error: '未授权' },
						{ status: 401, headers: corsHeaders }
					);
				}

				const token = authHeader.split(' ')[1];
				const username = await env.USERS_KV.get(`token:${token}`);

				if (!username) {
					return Response.json(
						{ error: 'Token 无效或已过期' },
						{ status: 401, headers: corsHeaders }
					);
				}

				// 从 URL 中获取文件名
				const fileName = decodeURIComponent(pathname.replace('/api/download/', ''));
				const key = `${username}/${fileName}`;

				// 从 R2 获取文件
				const object = await env.FILES_BUCKET.get(key);

				if (!object) {
					return Response.json(
						{ error: '文件不存在' },
						{ status: 404, headers: corsHeaders }
					);
				}

				// 返回文件流
				const headers = new Headers(corsHeaders);
				headers.set('Content-Type', object.httpMetadata?.contentType || 'application/octet-stream');
				headers.set('Content-Disposition', `attachment; filename="${object.customMetadata?.originalName || fileName}"`);
				headers.set('Content-Length', object.size.toString());

				return new Response(object.body, { headers });
			}

			// 删除文件
			if (pathname.startsWith('/api/delete/') && request.method === 'DELETE') {
				const authHeader = request.headers.get('Authorization');
				if (!authHeader || !authHeader.startsWith('Bearer ')) {
					return Response.json(
						{ error: '未授权' },
						{ status: 401, headers: corsHeaders }
					);
				}

				const token = authHeader.split(' ')[1];
				const username = await env.USERS_KV.get(`token:${token}`);

				if (!username) {
					return Response.json(
						{ error: 'Token 无效或已过期' },
						{ status: 401, headers: corsHeaders }
					);
				}

				// 从 URL 中获取文件名
				const fileName = decodeURIComponent(pathname.replace('/api/delete/', ''));
				const key = `${username}/${fileName}`;

				// 检查文件是否存在
				const object = await env.FILES_BUCKET.get(key);
				if (!object) {
					return Response.json(
						{ error: '文件不存在' },
						{ status: 404, headers: corsHeaders }
					);
				}

				// 删除文件
				await env.FILES_BUCKET.delete(key);

				return Response.json(
					{ message: '删除成功' },
					{ status: 200, headers: corsHeaders }
				);
			}

			// 原有的 API 端点
			if (pathname.startsWith('/api/')) {
				return Response.json(
					{ name: 'Cloudflare' },
					{ headers: corsHeaders }
				);
			}

			return new Response(null, { status: 404 });
		} catch (error) {
			console.error('Error:', error);
			return Response.json(
				{ error: '服务器内部错误' },
				{ status: 500, headers: corsHeaders }
			);
		}
	},
} satisfies ExportedHandler<Env>;
