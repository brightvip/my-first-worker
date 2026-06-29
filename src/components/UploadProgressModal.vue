<script setup lang="ts">
interface Props {
  visible: boolean
  fileName: string
  progress: number
}

defineProps<Props>()
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="visible" class="upload-modal-overlay">
        <div class="upload-modal-container">
          <div class="upload-header">
            <span class="upload-icon">📤</span>
            <h3 class="upload-title">文件上传中</h3>
          </div>
          
          <div class="upload-body">
            <p class="upload-filename" :title="fileName">{{ fileName }}</p>
            
            <div class="upload-progress-container">
              <div class="upload-progress-bar">
                <div 
                  class="upload-progress-fill" 
                  :style="{ width: progress + '%' }"
                ></div>
              </div>
              <span class="upload-progress-text">{{ progress }}%</span>
            </div>
            
            <p class="upload-hint">正在上传，请勿关闭或刷新页面...</p>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.upload-modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.8);
  backdrop-filter: blur(10px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
}

.upload-modal-container {
  background: linear-gradient(135deg, #1a1d3a 0%, #2d1b69 100%);
  border: 1px solid rgba(102, 126, 234, 0.3);
  border-radius: 16px;
  padding: 2.5rem;
  min-width: 450px;
  max-width: 550px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5),
              0 0 40px rgba(102, 126, 234, 0.4);
  animation: modalSlideIn 0.3s ease;
}

@keyframes modalSlideIn {
  from {
    opacity: 0;
    transform: translateY(-30px) scale(0.95);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.upload-header {
  display: flex;
  align-items: center;
  gap: 1rem;
  margin-bottom: 2rem;
}

.upload-icon {
  font-size: 2.5rem;
  animation: pulse 2s infinite;
}

@keyframes pulse {
  0%, 100% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.1);
  }
}

.upload-title {
  color: rgba(255, 255, 255, 0.95);
  font-size: 1.5rem;
  font-weight: 600;
  margin: 0;
}

.upload-body {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.upload-filename {
  color: rgba(255, 255, 255, 0.7);
  font-size: 0.95rem;
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 0.5rem;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 6px;
}

.upload-progress-container {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.upload-progress-bar {
  flex: 1;
  height: 12px;
  background: rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  overflow: hidden;
  position: relative;
}

.upload-progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #667eea 0%, #764ba2 100%);
  transition: width 0.3s ease;
  box-shadow: 0 0 20px rgba(102, 126, 234, 0.6);
  position: relative;
  overflow: hidden;
}

.upload-progress-fill::after {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: linear-gradient(
    90deg,
    transparent,
    rgba(255, 255, 255, 0.3),
    transparent
  );
  animation: shimmer 2s infinite;
}

@keyframes shimmer {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(100%);
  }
}

.upload-progress-text {
  color: #667eea;
  font-weight: 700;
  font-size: 1.2rem;
  min-width: 60px;
  text-align: right;
  text-shadow: 0 0 10px rgba(102, 126, 234, 0.5);
}

.upload-hint {
  color: rgba(255, 255, 255, 0.6);
  font-size: 0.9rem;
  margin: 0;
  text-align: center;
  font-style: italic;
}

/* 过渡动画 */
.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.3s ease;
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

.modal-enter-active .upload-modal-container,
.modal-leave-active .upload-modal-container {
  transition: transform 0.3s ease;
}

.modal-enter-from .upload-modal-container,
.modal-leave-to .upload-modal-container {
  transform: translateY(-30px) scale(0.95);
}
</style>
