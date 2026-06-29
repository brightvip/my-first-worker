<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()

const messages = ref<Array<{ role: string; text: string }>>([])
const input = ref('')
const sending = ref(false)

onMounted(() => {
  const token = localStorage.getItem('token')
  if (!token) return router.push('/auth')
})

async function sendMessage() {
  const token = localStorage.getItem('token')
  if (!token) return router.push('/auth')
  if (!input.value.trim()) return

  const userText = input.value.trim()
  messages.value.push({ role: 'user', text: userText })
  input.value = ''
  sending.value = true

  try {
    const resp = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ messages: messages.value }),
    })

    if (!resp.ok) {
      const err = await resp.json().catch(async () => {
        const text = await resp.text()
        return { error: text || '调用失败' }
      })
      const message = err.details || err.error || err.message || JSON.stringify(err) || '调用失败'
      messages.value.push({ role: 'assistant', text: `[错误] ${message}` })
      return
    }

    const data = await resp.json()
    const reply = formatAiReply(data)
    messages.value.push({ role: 'assistant', text: reply })
  } catch (err: any) {
    console.error(err)
    messages.value.push({ role: 'assistant', text: `[错误] ${err?.message || '网络或服务器错误'}` })
  } finally {
    sending.value = false
  }
}

function formatAiReply(data: any) {
  if (!data) return '未收到 AI 响应'
  if (typeof data === 'string') return data
  if (data.result?.reply) return data.result.reply
  if (data.result?.output_text) return data.result.output_text
  if (data.output_text) return data.output_text

  const output = data.result?.output || data?.output
  if (Array.isArray(output)) {
    const texts = output
      .map((item: any) => {
        if (!item) return ''
        if (typeof item === 'string') return item
        if (typeof item.content === 'string') return item.content
        if (Array.isArray(item.content)) {
          return item.content
            .map((contentItem: any) => (typeof contentItem === 'string' ? contentItem : contentItem?.text || ''))
            .join('')
        }
        return item.text || ''
      })
      .filter(Boolean)

    if (texts.length) return texts.join('\n')
  }

  return JSON.stringify(data)
}
</script>

<template>
  <main class="ai-chat-container">
    <header class="ai-chat-header">
      <h1>AI 对话</h1>
    </header>

    <section class="ai-chat-window">
      <div class="messages">
        <div v-for="(m, i) in messages" :key="i" :class="['msg', m.role]">{{ m.text }}</div>
      </div>

      <div class="chat-input">
        <input v-model="input" @keyup.enter="sendMessage" :disabled="sending" placeholder="请输入你的问题（回车发送）" />
        <button @click="sendMessage" :disabled="sending">发送</button>
      </div>
    </section>
  </main>
</template>

<style scoped>
.ai-chat-container {
  padding: 2rem;
  max-width: 900px;
  margin: 0 auto;
}
.ai-chat-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.25rem;
}
.ai-chat-window { display:flex; flex-direction:column; gap:1rem }
.messages { min-height: 280px; max-height: 60vh; overflow:auto; padding:1rem; background: linear-gradient(180deg, rgba(10,12,30,0.6), rgba(6,8,20,0.4)); border-radius:10px; border:1px solid rgba(102,126,234,0.06) }
.msg { padding:0.6rem 0.9rem; margin-bottom:0.6rem; border-radius:8px; max-width:78% }
.msg.user { background: linear-gradient(90deg, rgba(78,161,255,0.12), rgba(124,92,255,0.06)); margin-left:auto }
.msg.assistant { background: rgba(255,255,255,0.03); color: rgba(230,230,255,0.95); margin-right:auto }
.chat-input { display:flex; gap:0.5rem }
.chat-input input { flex:1; padding:0.6rem 0.8rem; border-radius:8px; border:1px solid rgba(255,255,255,0.06); background:transparent; color:inherit }
.chat-input button { padding:0.55rem 0.9rem; border-radius:8px; border:none; background: linear-gradient(90deg,#6ea8ff,#7c5cff); color:white; cursor:pointer }
.hint { color: rgba(200,200,255,0.8); margin-top: 1rem }
</style>