<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'
import { ref, onMounted, watch } from 'vue'

const isLoggedIn = ref(false)
const username = ref('')

// 检查登录状态
const checkLoginStatus = () => {
  const token = localStorage.getItem('token')
  const user = localStorage.getItem('username')
  if (token && user) {
    isLoggedIn.value = true
    username.value = user
  } else {
    isLoggedIn.value = false
    username.value = ''
  }
}

onMounted(() => {
  checkLoginStatus()
  
  // 监听自定义登录/登出事件
  window.addEventListener('auth-change', checkLoginStatus)
})

// 监听 storage 变化（其他标签页登录/退出时同步）
window.addEventListener('storage', checkLoginStatus)

const handleLogout = () => {
  localStorage.removeItem('token')
  localStorage.removeItem('username')
  isLoggedIn.value = false
  username.value = ''
  
  // 触发自定义事件
  window.dispatchEvent(new CustomEvent('auth-change'))
  
  window.location.href = '/'
}
</script>

<template>
  <header class="app-header">
    <nav class="app-nav">
      <div class="auth-section">
        <template v-if="isLoggedIn">
          <span class="user-info">👤 {{ username }}</span>
          <button @click="handleLogout" class="logout-btn">退出</button>
        </template>
        <template v-else>
          <RouterLink to="/auth" class="nav-link auth-link">登录/注册</RouterLink>
        </template>
      </div>
    </nav>
  </header>

  <RouterView />
</template>

<style scoped>
.app-header {
  background: transparent;
  border-bottom: none;
  padding: 1rem 2rem;
}

.app-nav {
  max-width: 1200px;
  margin: 0 auto;
  display: flex;
  justify-content: flex-end;
  align-items: center;
}

.auth-section {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 1rem;
}

.nav-link {
  text-decoration: none;
  color: var(--color-text);
  font-weight: 500;
  padding: 0.5rem 1rem;
  border-radius: 6px;
  transition: all 0.3s ease;
}

.nav-link:hover {
  background: var(--color-background-mute);
  color: #667eea;
}

.nav-link.router-link-exact-active {
  color: #667eea;
  background: rgba(102, 126, 234, 0.1);
}

.auth-link {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white !important;
  padding: 0.5rem 1.5rem;
  border-radius: 8px;
  box-shadow: 0 4px 15px rgba(102, 126, 234, 0.4);
}

.auth-link:hover {
  box-shadow: 0 6px 20px rgba(102, 126, 234, 0.6);
  transform: translateY(-2px);
}

.user-info {
  color: rgba(255, 255, 255, 0.9);
  font-weight: 600;
  font-size: 1rem;
  text-shadow: 0 0 10px rgba(102, 126, 234, 0.5);
}

.logout-btn {
  background: rgba(255, 71, 87, 0.2);
  border: 1px solid rgba(255, 71, 87, 0.5);
  color: #ff4757;
  padding: 0.5rem 1rem;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 500;
  transition: all 0.3s ease;
}

.logout-btn:hover {
  background: rgba(255, 71, 87, 0.3);
  box-shadow: 0 4px 15px rgba(255, 71, 87, 0.4);
}
</style>
