/* script.js: 實現所有遊戲邏輯，包括玩家控制、移動、戰鬥、物理效果和勝負判斷。 */

// --- 1. 遊戲設定與初始化 ---
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// 設定畫布大小
canvas.width = 1024;
canvas.height = 576;

// 遊戲常數
const gravity = 0.7;
const gameTime = 60; // 遊戲時間（秒）
const dashSpeed = 15; // 衝刺速度
const dashDuration = 150; // 衝刺持續時間 (ms)
const dashCooldown = 750; // 衝刺冷卻時間 (ms)
const dashCost = 30; // 衝刺能量消耗
const knockbackForce = 10; // 擊退力度
const knockbackDuration = 150; // 擊退持續時間 (ms)
const hitFlashDuration = 100; // 被擊中閃白持續時間 (ms)
const koSlowMotionDuration = 1500; // KO 慢動作持續時間 (ms)

const normalAttackDamage = 10; // 普通攻擊傷害
const normalAttackCost = 20; // 普通攻擊能量消耗
const normalAttackCooldown = 250; // 普通攻擊冷卻時間 (ms)
const normalAttackDuration = 100; // 普通攻擊持續時間 (ms)

const parryWindowDuration = 200; // 反擊判定窗口持續時間 (ms) - 增加
const parryInvincibilityDuration = 300; // 反擊成功後無敵時間 (ms)
const parryEnergyGain = 10; // 反擊成功後能量回復
const parryKnockbackForce = 15; // 反擊擊退力度 (比普通擊退強)
const parryCooldown = 500; // 反擊冷卻時間 (ms) - 減少

// 遊戲狀態
let timer = gameTime;
let gameOver = false;
let gameWinner = null;
let screenShake = { intensity: 0, duration: 0 };
let gameFrozen = false; // 新增旗標，用於慢動作時凍結遊戲邏輯
let countdownIntervalId; // 用於儲存計時器 ID，以便重置
let requestAnimationFrameId; // 用於追蹤 requestAnimationFrame 的 ID

// --- 2. 背景與場景 ---
// 使用漸層作為簡單背景
const background = ctx.createLinearGradient(0, 0, 0, canvas.height);
background.addColorStop(0, '#2c3e50');
background.addColorStop(1, '#3498db');

// --- 3. 玩家類別 (Player Class) ---
class Player {
    constructor({ position, velocity, color, controls, attackBox, energyColor }) {
        // 初始位置與速度
        this.initialPosition = { ...position };
        this.initialVelocity = { ...velocity };

        // 位置與移動
        this.position = { ...position };
        this.velocity = { ...velocity };
        this.width = 50;
        this.height = 150;
        this.lastDirection = 'right';

        // 戰鬥屬性
        this.health = 100;
        this.energy = 100;
        this.isAttacking = false; // 普通攻擊狀態
        this.attackHitRegistered = false; // 追蹤本次攻擊是否命中

        this.attackBox = { // 普通攻擊框的相對位置與大小
            position: { x: this.position.x, y: this.position.y },
            offset: attackBox.offset,
            width: attackBox.width,
            height: attackBox.height
        };

        this.lastAttackTime = 0;

        // 衝刺屬性
        this.isDashing = false;
        this.lastDashTime = 0;

        // 受擊屬性
        this.isHit = false; // 用於閃白特效
        this.isKnockedBack = false; // 用於擊退狀態
        this.isInvincible = false; // 新增無敵狀態

        // 反擊屬性
        this.isParrying = false; // 反擊判定窗口狀態
        this.lastParryTime = 0;

        // 視覺與控制
        this.color = color;
        this.energyColor = energyColor;
        this.controls = controls;
        this.keys = { // 用於追蹤按鍵狀態
            up: { pressed: false },
            left: { pressed: false },
            right: { pressed: false },
            attack: { pressed: false },
            dash: { pressed: false }, // 新增衝刺按鍵狀態
            parry: { pressed: false } // 新增反擊按鍵狀態
        };
    }

    // 重置玩家狀態
    reset() {
        this.position = { ...this.initialPosition };
        this.velocity = { ...this.initialVelocity };
        this.health = 100;
        this.energy = 100;
        this.isAttacking = false;
        this.attackHitRegistered = false;
        this.lastAttackTime = 0;
        this.isDashing = false;
        this.lastDashTime = 0;
        this.isHit = false;
        this.isKnockedBack = false;
        this.isInvincible = false;
        this.isParrying = false;
        this.lastParryTime = 0;
        this.lastDirection = 'right';
        // 重置按鍵狀態
        for (const key in this.keys) {
            this.keys[key].pressed = false;
        }
    }

    // 繪製玩家
    draw() {
        ctx.fillStyle = this.color;
        // 如果無敵，顏色變淺
        if (this.isInvincible) {
            ctx.fillStyle = `rgba(${parseInt(this.color.slice(1,3), 16)}, ${parseInt(this.color.slice(3,5), 16)}, ${parseInt(this.color.slice(5,7), 16)}, 0.5)`;
        } else if (this.isParrying) { // 新增：如果正在反擊，顯示不同顏色
            ctx.fillStyle = `rgba(255, 255, 0, 0.7)`; // 黃色半透明
        }
        ctx.fillRect(this.position.x, this.position.y, this.width, this.height);

        // 繪製攻擊框 (僅在攻擊時)
        if (this.isAttacking) {
            // 攻擊閃光特效
            ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
            ctx.fillRect(this.attackBox.position.x, this.attackBox.position.y, this.attackBox.width, this.attackBox.height);
        }

        // 受擊閃白特效
        if (this.isHit) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.5)'; // 半透明白色
            ctx.fillRect(this.position.x, this.position.y, this.width, this.height);
        }
    }

    // 更新玩家狀態
    update() {
        // 更新普通攻擊框位置
        if (this.lastDirection === 'right') {
            this.attackBox.position.x = this.position.x + this.attackBox.offset.x;
        } else {
            this.attackBox.position.x = this.position.x - this.attackBox.offset.x - this.attackBox.width + this.width;
        }
        this.attackBox.position.y = this.position.y + this.attackBox.offset.y;

        // 繪製玩家
        this.draw();

        // 處理水平移動：優先級 (衝刺 > 擊退 > 玩家輸入)
        if (!this.isDashing && !this.isKnockedBack) { // 只有在沒有衝刺也沒有被擊退時，才處理玩家輸入
            this.velocity.x = 0; // 預設為停止
            if (this.keys.left.pressed) {
                this.velocity.x = -5;
                this.lastDirection = 'left';
            } else if (this.keys.right.pressed) {
                this.velocity.x = 5;
                this.lastDirection = 'right';
            }
        }

        // 更新位置
        this.position.x += this.velocity.x;
        this.position.y += this.velocity.y;

        // 重力效果
        if (this.position.y + this.height + this.velocity.y >= canvas.height) {
            this.velocity.y = 0;
            this.position.y = canvas.height - this.height; // 確保不會掉出底部
        } else {
            this.velocity.y += gravity;
        }

        // 防止玩家移出畫布
        if (this.position.x < 0) this.position.x = 0;
        if (this.position.x + this.width > canvas.width) this.position.x = canvas.width - this.width;

        // 能量恢復
        if (this.energy < 100) {
            this.energy += 0.5; // 增加恢復速度
        }
    }

    // 普通攻擊方法
    attack() {
        const now = Date.now();
        if (this.energy >= normalAttackCost && now - this.lastAttackTime > normalAttackCooldown) {
            this.isAttacking = true;
            this.attackHitRegistered = false; // 重置命中標記
            this.energy -= normalAttackCost;
            this.lastAttackTime = now;

            setTimeout(() => {
                this.isAttacking = false;
                if (!this.attackHitRegistered) { // 如果攻擊結束且未命中，播放揮空音效
                    playMissSound();
                }
            }, normalAttackDuration); // 普通攻擊持續時間
        }
    }

    // 衝刺方法
    dash() {
        const now = Date.now();
        if (this.energy >= dashCost && now - this.lastDashTime > dashCooldown && !this.isDashing) {
            this.isDashing = true;
            this.energy -= dashCost;
            this.lastDashTime = now;

            // 根據面向方向設定衝刺速度
            this.velocity.x = (this.lastDirection === 'right' ? dashSpeed : -dashSpeed);

            setTimeout(() => {
                this.isDashing = false;
                this.velocity.x = 0; // 衝刺結束後停止水平移動
            }, dashDuration);
        }
    }

    // 反擊方法
    parry() {
        console.log('Player', this.color, 'Parry key pressed.'); // DEBUG LOG
        const now = Date.now();
        // 暫時移除冷卻時間檢查，用於偵錯
        // if (now - this.lastParryTime > parryCooldown) {
            this.isParrying = true;
            this.lastParryTime = now;
            console.log('Player', this.color, 'isParrying set to true.'); // DEBUG LOG

            setTimeout(() => {
                this.isParrying = false;
                console.log('Player', this.color, 'isParrying set to false.'); // DEBUG LOG
            }, parryWindowDuration); // 反擊判定窗口
        // } else {
        //     console.log('Player', this.color, 'Parry on cooldown.'); // DEBUG LOG
        // }
    }
}

// --- 4. 實例化玩家 ---
const player1 = new Player({
    position: { x: 100, y: 0 },
    velocity: { x: 0, y: 0 },
    color: 'red',
    energyColor: '#ff4757',
    controls: { up: 'w', left: 'a', right: 'd', attack: ' ', dash: 'shift', parry: 'z' }, // 修正 dash 為小寫
    attackBox: { offset: { x: 50, y: 50 }, width: 100, height: 50 }
});

const player2 = new Player({
    position: { x: canvas.width - 150, y: 100 },
    velocity: { x: 0, y: 0 },
    color: 'blue',
    energyColor: '#487eb0',
    controls: { up: 'arrowup', left: 'arrowleft', right: 'arrowright', attack: 'enter', dash: '\\', parry: '/' }, // 修正為小寫
    attackBox: { offset: { x: 50, y: 50 }, width: 100, height: 50 }
});

// --- 5. 遊戲 UI 繪製 ---
function drawUI() {
    // 玩家 1 UI
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fillRect(20, 20, 400, 100); // 調整 UI 背景框高度
    ctx.font = '24px Arial';
    ctx.fillStyle = 'white';
    ctx.fillText('Player 1', 30, 50);
    // 血條
    ctx.fillStyle = 'grey';
    ctx.fillRect(30, 70, 380, 20); // 調整 Y 軸位置和高度
    ctx.fillStyle = player1.color;
    ctx.fillRect(30, 70, (player1.health / 100) * 380, 20); // 調整 Y 軸位置和高度
    // 能量條
    ctx.fillStyle = 'grey';
    ctx.fillRect(30, 95, 380, 10); // 調整 Y 軸位置和高度
    ctx.fillStyle = player1.energyColor;
    ctx.fillRect(30, 95, (player1.energy / 100) * 380, 10); // 調整 Y 軸位置和高度

    // 玩家 2 UI
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fillRect(canvas.width - 420, 20, 400, 100); // 調整 UI 背景框高度
    ctx.fillStyle = 'white';
    ctx.fillText('Player 2', canvas.width - 410, 50);
    // 血條
    ctx.fillStyle = 'grey';
    ctx.fillRect(canvas.width - 410, 70, 380, 20); // 調整 Y 軸位置和高度
    ctx.fillStyle = player2.color;
    ctx.fillRect(canvas.width - 410, 70, (player2.health / 100) * 380, 20); // 調整 Y 軸位置和高度
    // 能量條
    ctx.fillStyle = 'grey';
    ctx.fillRect(canvas.width - 410, 95, 380, 10); // 調整 Y 軸位置和高度
    ctx.fillStyle = player2.energyColor;
    ctx.fillRect(canvas.width - 410, 95, (player2.energy / 100) * 380, 10); // 調整 Y 軸位置和高度

    // 計時器
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.fillRect(canvas.width / 2 - 50, 20, 100, 50);
    ctx.font = '40px Arial';
    ctx.fillStyle = 'white';
    ctx.textAlign = 'center';
    ctx.fillText(timer, canvas.width / 2, 60);
    ctx.textAlign = 'left';
}

// --- 6. 碰撞檢測 ---
function checkCollision({ player, opponent }) {
    let currentAttackBox = null;
    let damage = 0;

    if (player.isAttacking) {
        currentAttackBox = player.attackBox;
        damage = normalAttackDamage;
    }

    // 檢查攻擊是否命中
    if (currentAttackBox &&
        currentAttackBox.position.x < opponent.position.x + opponent.width &&
        currentAttackBox.position.x + currentAttackBox.width > opponent.position.x &&
        currentAttackBox.position.y < opponent.position.y + opponent.height &&
        currentAttackBox.position.y + currentAttackBox.height > opponent.position.y) {
        
        // 如果對手正在反擊窗口內
        if (opponent.isParrying) {
            console.log('Parry successful!', opponent.color); // DEBUG LOG
            // 成功反擊！
            playParrySound();

            // 攻擊方 (player) 被擊退
            player.isKnockedBack = true;
            const knockbackDirection = (opponent.position.x < player.position.x) ? 1 : -1; // 反擊方向
            player.velocity.x = knockbackDirection * parryKnockbackForce;
            setTimeout(() => {
                player.velocity.x = 0;
                player.isKnockedBack = false;
            }, knockbackDuration);

            // 反擊方 (opponent) 獲得無敵和能量
            opponent.isInvincible = true;
            opponent.energy = Math.min(100, opponent.energy + parryEnergyGain);
            setTimeout(() => {
                opponent.isInvincible = false;
            }, parryInvincibilityDuration);

            // 取消攻擊方的攻擊狀態
            player.isAttacking = false;
            player.attackHitRegistered = true; // 避免播放揮空音效

            return; // 反擊成功，不執行普通命中邏輯
        }

        // 如果對手不在無敵狀態
        if (!opponent.isInvincible) {
            // 確保一次攻擊只觸發一次傷害
            if (!player.attackHitRegistered) { // 只有在尚未註冊命中時才處理
                player.attackHitRegistered = true; // 標記為已命中
                player.isAttacking = false; // 攻擊命中後立即結束攻擊狀態

                opponent.health -= damage;
                if (opponent.health < 0) opponent.health = 0;

                // 觸發畫面抖動
                screenShake.intensity = 10;
                screenShake.duration = 10; // 抖動 10 幀

                // 擊退效果
                opponent.isKnockedBack = true; // 設定為擊退狀態
                const knockbackDirection = (player.position.x < opponent.position.x) ? 1 : -1; // 1 為向右擊退，-1 為向左擊退
                opponent.velocity.x = knockbackDirection * knockbackForce;
                setTimeout(() => {
                    opponent.velocity.x = 0; // 短暫擊退後停止水平速度
                    opponent.isKnockedBack = false; // 結束擊退狀態
                }, knockbackDuration); // 使用定義的擊退持續時間

                // 受擊閃白效果
                opponent.isHit = true;
                setTimeout(() => {
                    opponent.isHit = false;
                }, hitFlashDuration);

                playHitSound(); // 播放命中音效
            }
        }
    }
}

// --- 7. 遊戲結束邏輯 ---
function checkGameOver() {
    if (player1.health <= 0 || player2.health <= 0 || timer <= 0) {
        if (gameFrozen) return; // 如果遊戲已凍結，則不重複觸發

        // 判斷贏家 (立即判斷，用於慢動作結束後顯示)
        if (player1.health > player2.health) {
            gameWinner = 'Player 1 Wins!';
        } else if (player2.health > player1.health) {
            gameWinner = 'Player 2 Wins!';
        } else {
            gameWinner = 'Draw!';
        }

        // 如果是 KO (生命值歸零)，觸發慢動作
        if (player1.health <= 0 || player2.health <= 0) {
            gameFrozen = true; // 凍結遊戲更新
            setTimeout(() => {
                gameOver = true; // 慢動作結束後，設定遊戲結束
                gameFrozen = false; // 重置凍結旗標
            }, koSlowMotionDuration);
        } else { // 如果是時間到，直接結束遊戲
            gameOver = true;
        }
    }
}

// --- 8. 遊戲主迴圈 (Game Loop) ---
function animate() {
    try { // 加入 try...catch 區塊以捕捉錯誤
        if (gameOver) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.font = '60px Arial';
            ctx.fillStyle = 'white';
            ctx.textAlign = 'center';
            ctx.fillText(gameWinner, canvas.width / 2, canvas.height / 2 - 50);

            // 繪製「再玩一次」按鈕
            const buttonWidth = 200;
            const buttonHeight = 60;
            const buttonX = canvas.width / 2 - buttonWidth / 2;
            const buttonY = canvas.height / 2 + 20;

            ctx.fillStyle = '#28a745'; // 綠色按鈕
            ctx.fillRect(buttonX, buttonY, buttonWidth, buttonHeight);

            ctx.font = '30px Arial';
            ctx.fillStyle = 'white';
            ctx.fillText('再玩一次', canvas.width / 2, buttonY + buttonHeight / 2 + 10);

            // 遊戲結束時，停止動畫循環
            if (requestAnimationFrameId) {
                cancelAnimationFrame(requestAnimationFrameId);
                requestAnimationFrameId = undefined; // 清除 ID
            }
            return;
        }

        // 清除整個畫布，確保每一幀都是乾淨的
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // 畫面抖動效果
        ctx.save();
        if (screenShake.duration > 0) {
            const dx = (Math.random() - 0.5) * screenShake.intensity;
            const dy = (Math.random() - 0.5) * screenShake.intensity;
            ctx.translate(dx, dy);
            screenShake.duration--;
        } else {
            screenShake.intensity = 0;
        }

        // 繪製背景
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // 如果遊戲凍結 (慢動作中)，只繪製不更新邏輯
        if (gameFrozen) {
            player1.draw(); // 只繪製，不更新
            player2.draw(); // 只繪製，不更新
            drawUI();
            ctx.restore();
            requestAnimationFrameId = requestAnimationFrame(animate); // 繼續繪製凍結狀態
            return; // 跳過更新邏輯
        }

        // 更新與繪製玩家
        player1.update();
        player2.update();

        // 繪製 UI
        drawUI();

        // 碰撞檢測
        checkCollision({ player: player1, opponent: player2 });
        checkCollision({ player: player2, opponent: player1 });

        // 檢查遊戲是否結束
        checkGameOver();

        ctx.restore();

        // 循環動畫
        requestAnimationFrameId = requestAnimationFrame(animate);
    } catch (error) {
        console.error("Error in animate loop:", error);
        // 停止循環以防止更多錯誤
        if (requestAnimationFrameId) {
            cancelAnimationFrame(requestAnimationFrameId);
            requestAnimationFrameId = undefined;
        }
    }
}

// --- 9. 控制器與事件監聽 ---
window.addEventListener('keydown', (event) => {
    if (gameOver || gameFrozen) return; // 遊戲結束或凍結時不處理輸入
    const key = event.key.toLowerCase(); // 將 event.key 轉換為小寫
    console.log('Key pressed:', key); // DEBUG LOG

    // 玩家 1 控制
    if (key === player1.controls.left) player1.keys.left.pressed = true;
    if (key === player1.controls.right) player1.keys.right.pressed = true;
    if (key === player1.controls.up && player1.position.y + player1.height >= canvas.height) player1.velocity.y = -20;
    if (key === player1.controls.attack) player1.attack();
    if (key === player1.controls.dash) player1.dash(); // 處理衝刺鍵
    if (key === player1.controls.parry) player1.parry(); // 處理反擊鍵

    // 玩家 2 控制
    if (key === player2.controls.left) player2.keys.left.pressed = true;
    if (key === player2.controls.right) player2.keys.right.pressed = true;
    if (key === player2.controls.up && player2.position.y + player2.height >= canvas.height) player2.velocity.y = -20;
    if (key === player2.controls.attack) player2.attack();
    if (key === player2.controls.dash) player2.dash(); // 處理衝刺鍵
    if (key === player2.controls.parry) player2.parry(); // 處理反擊鍵
});

window.addEventListener('keyup', (event) => {
    const key = event.key.toLowerCase(); // 將 event.key 轉換為小寫

    // 玩家 1
    if (key === player1.controls.left) player1.keys.left.pressed = false;
    if (key === player1.controls.right) player1.keys.right.pressed = false;

    // 玩家 2
    if (key === player2.controls.left) player2.keys.left.pressed = false;
    if (key === player2.controls.right) player2.keys.right.pressed = false;
});

// --- 處理「再玩一次」按鈕點擊 ---
canvas.addEventListener('click', (event) => {
    if (gameOver) {
        const rect = canvas.getBoundingClientRect();
        const mouseX = event.clientX - rect.left;
        const mouseY = event.clientY - rect.top;

        const buttonWidth = 200;
        const buttonHeight = 60;
        const buttonX = canvas.width / 2 - buttonWidth / 2;
        const buttonY = canvas.height / 2 + 20;

        // 檢查點擊是否在按鈕範圍內
        if (mouseX > buttonX && mouseX < buttonX + buttonWidth &&
            mouseY > buttonY && mouseY < buttonY + buttonHeight) {
            resetGame();
        }
    }
});

// --- 10. 遊戲重置函數 ---
function resetGame() {
    // 重置遊戲狀態
    timer = gameTime;
    gameOver = false;
    gameWinner = null;
    screenShake = { intensity: 0, duration: 0 };
    gameFrozen = false;

    // 重置玩家狀態
    player1.reset();
    player2.reset();

    // 清除舊的計時器並啟動新的計時器
    clearInterval(countdownIntervalId);
    startCountdown();

    // 取消任何現有的動畫幀請求，然後重新啟動新的循環
    if (requestAnimationFrameId) {
        cancelAnimationFrame(requestAnimationFrameId);
        requestAnimationFrameId = undefined; // 清除 ID
    }
    startGameLoop(); // 這將會呼叫 requestAnimationFrame(animate)
}

// --- 11. 啟動倒數計時器 ---
function startCountdown() {
    countdownIntervalId = setInterval(() => {
        if (gameOver || gameFrozen) return; // 遊戲結束或凍結時不更新計時器
        if (timer > 0) {
            timer--;
        } else {
            if (!gameOver) checkGameOver();
            clearInterval(countdownIntervalId);
        }
    }, 1000);
}

// --- 12. 音效模組 (使用 Web Audio API 生成簡單音效) ---
const audioContext = new (window.AudioContext || window.webkitAudioContext)();

function playSound(frequency, duration, type, volume = 0.5) {
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();

    oscillator.type = type; // 'sine', 'square', 'sawtooth', 'triangle'
    oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
    gainNode.gain.setValueAtTime(volume, audioContext.currentTime);

    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);

    oscillator.start();
    gainNode.gain.exponentialRampToValueAtTime(0.00001, audioContext.currentTime + duration / 1000);
    oscillator.stop(audioContext.currentTime + duration / 1000);
}

function playHitSound() {
    playSound(200, 150, 'square', 0.7); // 低頻方波，有衝擊感
}

function playMissSound() {
    playSound(800, 100, 'sine', 0.3); // 高頻正弦波，輕快
}

function playParrySound() {
    playSound(1200, 80, 'triangle', 0.6); // 高頻三角波，清脆
}

// --- 13. 啟動遊戲 ---
function startGameLoop() {
    if (!requestAnimationFrameId) { // 確保沒有重複啟動
        requestAnimationFrameId = requestAnimationFrame(animate);
    }
}

startCountdown();
startGameLoop();
