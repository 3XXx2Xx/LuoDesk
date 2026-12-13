package io.luodesk.tablet.ui.views

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Build
import androidx.compose.material.icons.rounded.Code
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.luodesk.tablet.state.LuoDeskUiState
import io.luodesk.tablet.state.formatRelativeAge
import io.luodesk.tablet.ui.glass.GlassStatusPill
import io.luodesk.tablet.ui.glass.LiquidGlassButton
import io.luodesk.tablet.ui.glass.LiquidGlassCard
import io.luodesk.tablet.ui.glass.LocalGlassEnv

@Composable
fun WorkbenchScreen(
    state: LuoDeskUiState,
    onSelectAgent: (String) -> Unit,
    onSelectSession: (String) -> Unit,
    onCreateSession: (agentId: String, title: String?, projectPath: String?) -> Unit,
    onSendMessage: (sessionId: String, agentId: String, content: String) -> Unit,
    onAbortSession: (sessionId: String, agentId: String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val env = LocalGlassEnv.current
    val activeAgentId = state.selectedAgentId ?: state.snapshot.agents.firstOrNull()?.id
    val activeAgent = state.snapshot.agents.firstOrNull { it.id == activeAgentId }
    val sessions = remember(activeAgentId, state.snapshot.sessions) {
        state.snapshot.sessions.filter { activeAgentId == null || it.agentId == activeAgentId }
            .sortedByDescending { it.updatedAtMs }
    }
    val activeSessionId = state.selectedSessionId ?: sessions.firstOrNull()?.id
    val activeSession = sessions.firstOrNull { it.id == activeSessionId }
    val detail = activeSessionId?.let { state.sessionDetails[it] }

    var composer by remember(activeSessionId) { mutableStateOf("") }
    var activeDetailTab by remember { mutableStateOf(0) } // 0=对话, 1=工具, 2=Diff

    Row(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 20.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        // Left Sidebar: Agent selector + Session List
        LiquidGlassCard(
            modifier = Modifier
                .width(330.dp)
                .fillMaxHeight(),
            cornerRadius = 26.dp,
        ) {
            Column(
                modifier = Modifier.fillMaxSize().padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    state.snapshot.agents.forEach { agent ->
                        val selected = agent.id == activeAgentId
                        LiquidGlassButton(
                            onClick = { onSelectAgent(agent.id) },
                            accent = selected,
                            horizontalPadding = 12.dp,
                            verticalPadding = 6.dp,
                            modifier = Modifier.weight(1f),
                        ) {
                            Text(
                                text = agent.displayName,
                                color = Color.White,
                                fontSize = 12.5.sp,
                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                maxLines = 1,
                            )
                        }
                    }
                    if (activeAgent != null && activeAgent.capabilities.createSession) {
                        LiquidGlassButton(
                            onClick = { onCreateSession(activeAgent.id, "平板新建任务", null) },
                            horizontalPadding = 8.dp,
                            verticalPadding = 6.dp,
                        ) {
                            Icon(Icons.Rounded.Add, "新建会话", tint = env.textPrimary, modifier = Modifier.size(16.dp))
                        }
                    }
                }

                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    items(sessions, key = { it.id }) { s ->
                        val selected = s.id == activeSessionId
                        val shape = RoundedCornerShape(14.dp)
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(shape)
                                .background(
                                    if (selected) env.theme.accent.copy(alpha = 0.22f)
                                    else Color.White.copy(alpha = 0.05f)
                                )
                                .border(
                                    1.dp,
                                    if (selected) env.theme.accent.copy(alpha = 0.50f)
                                    else Color.White.copy(alpha = 0.09f),
                                    shape,
                                )
                                .clickable { onSelectSession(s.id) }
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    modifier = Modifier.weight(1f),
                                ) {
                                    if (!s.projectName.isNullOrBlank()) {
                                        Icon(Icons.Rounded.Folder, null, tint = env.textMuted, modifier = Modifier.size(12.dp))
                                        Text(s.projectName, color = env.textMuted, fontSize = 11.sp, maxLines = 1)
                                    }
                                    if (s.protectedSelf) {
                                        Icon(Icons.Rounded.Lock, "只读保护", tint = Color(0xFFFBBF24), modifier = Modifier.size(12.dp))
                                    }
                                }
                                Text(formatRelativeAge(s.updatedAtMs), color = env.textMuted, fontSize = 10.5.sp)
                            }
                            Text(
                                text = s.title,
                                color = env.textPrimary,
                                fontSize = 13.sp,
                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }
        }

        // Right Main Area: Session Timeline + Tools + Diffs + Composer
        LiquidGlassCard(
            modifier = Modifier
                .weight(1f)
                .fillMaxHeight(),
            cornerRadius = 26.dp,
        ) {
            if (activeSession == null) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text("请在左侧选择一个 Agent 会话", color = env.textMuted, fontSize = 14.sp)
                }
            } else {
                Column(
                    modifier = Modifier.fillMaxSize().padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    // Header
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = activeSession.title,
                                color = env.textPrimary,
                                fontSize = 17.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = "${activeSession.agentId} · ${activeSession.projectPath ?: "工作区"}",
                                color = env.textMuted,
                                fontSize = 11.5.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf(
                                0 to "对话 (${detail?.messages?.size ?: 0})",
                                1 to "工具 (${detail?.tools?.size ?: 0})",
                                2 to "Diff (${detail?.diffs?.size ?: 0})",
                            ).forEach { (idx, label) ->
                                LiquidGlassButton(
                                    onClick = { activeDetailTab = idx },
                                    accent = activeDetailTab == idx,
                                    horizontalPadding = 10.dp,
                                    verticalPadding = 5.dp,
                                ) {
                                    Text(label, color = Color.White, fontSize = 11.5.sp)
                                }
                            }
                            if (activeSession.workState == "working" && activeAgent?.capabilities?.abortTurn == true) {
                                LiquidGlassButton(
                                    onClick = { onAbortSession(activeSession.id, activeSession.agentId) },
                                    tint = Color(0x44EF4444),
                                    horizontalPadding = 10.dp,
                                    verticalPadding = 5.dp,
                                ) {
                                    Icon(Icons.Rounded.Stop, null, tint = Color(0xFFFECACA), modifier = Modifier.size(14.dp))
                                    Text("中止", color = Color(0xFFFECACA), fontSize = 11.5.sp)
                                }
                            }
                        }
                    }

                    // Content list
                    LazyColumn(
                        modifier = Modifier.weight(1f).fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        when (activeDetailTab) {
                            0 -> {
                                val msgs = detail?.messages.orEmpty()
                                if (msgs.isEmpty()) {
                                    item {
                                        Text("暂无会话消息记录", color = env.textMuted, fontSize = 13.sp)
                                    }
                                } else {
                                    items(msgs, key = { it.id }) { m ->
                                        val isUser = m.role == "user"
                                        Column(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clip(RoundedCornerShape(16.dp))
                                                .background(
                                                    if (isUser) env.theme.accent.copy(alpha = 0.18f)
                                                    else Color.White.copy(alpha = 0.06f)
                                                )
                                                .border(
                                                    1.dp,
                                                    if (isUser) env.theme.accent.copy(alpha = 0.40f)
                                                    else Color.White.copy(alpha = 0.10f),
                                                    RoundedCornerShape(16.dp),
                                                )
                                                .padding(14.dp),
                                            verticalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Text(
                                                text = if (isUser) "你" else m.agentId,
                                                color = if (isUser) env.theme.accent else env.textMuted,
                                                fontSize = 11.5.sp,
                                                fontWeight = FontWeight.SemiBold,
                                            )
                                            if (!m.reasoning.isNullOrBlank()) {
                                                Text(
                                                    text = "思考：${m.reasoning}",
                                                    color = env.textMuted,
                                                    fontSize = 12.sp,
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .clip(RoundedCornerShape(10.dp))
                                                        .background(Color(0x33000000))
                                                        .padding(8.dp),
                                                )
                                            }
                                            Text(
                                                text = m.content,
                                                color = env.textPrimary,
                                                fontSize = 13.5.sp,
                                                lineHeight = 20.sp,
                                            )
                                        }
                                    }
                                }
                            }
                            1 -> {
                                val tools = detail?.tools.orEmpty()
                                if (tools.isEmpty()) {
                                    item { Text("暂无工具执行记录", color = env.textMuted, fontSize = 13.sp) }
                                } else {
                                    items(tools, key = { it.id }) { t ->
                                        Column(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clip(RoundedCornerShape(14.dp))
                                                .background(Color.White.copy(alpha = 0.06f))
                                                .padding(12.dp),
                                            verticalArrangement = Arrangement.spacedBy(4.dp),
                                        ) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                            ) {
                                                Icon(Icons.Rounded.Build, null, tint = env.theme.accent, modifier = Modifier.size(14.dp))
                                                Text(t.toolName, color = env.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                                GlassStatusPill { Text(t.status, color = env.textSecondary, fontSize = 10.sp) }
                                            }
                                            Text(t.summary, color = env.textSecondary, fontSize = 12.5.sp)
                                            if (!t.command.isNullOrBlank()) {
                                                Text(t.command, color = Color(0xFF93C5FD), fontFamily = FontFamily.Monospace, fontSize = 11.5.sp)
                                            }
                                        }
                                    }
                                }
                            }
                            else -> {
                                val diffs = detail?.diffs.orEmpty()
                                if (diffs.isEmpty()) {
                                    item { Text("暂无代码 Diff 变更", color = env.textMuted, fontSize = 13.sp) }
                                } else {
                                    items(diffs, key = { it.id }) { d ->
                                        Column(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clip(RoundedCornerShape(14.dp))
                                                .background(Color.White.copy(alpha = 0.06f))
                                                .padding(12.dp),
                                            verticalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            ) {
                                                Icon(Icons.Rounded.Code, null, tint = env.theme.accent, modifier = Modifier.size(15.dp))
                                                Text(d.filePath, color = env.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                                                Text("+${d.addedLines}", color = Color(0xFF6EE7B7), fontSize = 11.5.sp)
                                                Text("-${d.removedLines}", color = Color(0xFFFCA5A5), fontSize = 11.5.sp)
                                            }
                                            Column(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .clip(RoundedCornerShape(10.dp))
                                                    .background(Color(0x55040A12))
                                                    .padding(10.dp),
                                            ) {
                                                d.unifiedDiff.lines().take(60).forEach { line ->
                                                    val color = when {
                                                        line.startsWith("+") -> Color(0xFF6EE7B7)
                                                        line.startsWith("-") -> Color(0xFFFCA5A5)
                                                        line.startsWith("@@") -> Color(0xFF93C5FD)
                                                        else -> env.textSecondary
                                                    }
                                                    Text(line, color = color, fontFamily = FontFamily.Monospace, fontSize = 11.sp)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // Message Composer
                    val canSend = !activeSession.readOnly && !activeSession.protectedSelf &&
                        (activeAgent?.capabilities?.sendMessage != false)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(CircleShape)
                                .background(Color.White.copy(alpha = 0.09f))
                                .border(1.dp, Color.White.copy(alpha = 0.20f), CircleShape)
                                .padding(horizontal = 16.dp, vertical = 11.dp),
                        ) {
                            if (composer.isEmpty()) {
                                Text(
                                    text = if (canSend) "向 ${activeSession.agentId} 发送指令…" else "当前会话处于受保护只读模式",
                                    color = env.textMuted,
                                    fontSize = 13.5.sp,
                                )
                            }
                            BasicTextField(
                                value = composer,
                                onValueChange = { if (canSend) composer = it },
                                enabled = canSend,
                                singleLine = true,
                                textStyle = TextStyle(color = env.textPrimary, fontSize = 13.5.sp),
                                cursorBrush = SolidColor(env.theme.accent),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                        LiquidGlassButton(
                            onClick = {
                                val text = composer.trim()
                                if (text.isNotEmpty()) {
                                    onSendMessage(activeSession.id, activeSession.agentId, text)
                                    composer = ""
                                }
                            },
                            enabled = canSend && composer.isNotBlank(),
                            accent = true,
                        ) {
                            Icon(Icons.AutoMirrored.Rounded.Send, "发送", tint = Color.White, modifier = Modifier.size(16.dp))
                            Text("发送", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
    }
}
