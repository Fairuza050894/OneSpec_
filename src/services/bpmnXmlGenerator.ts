/**
 * OneSpec SDLC Workbench - Deterministic ISO/IEC 19510 (BPMN 2.0) XML Generator
 * Standard namespace: http://www.omg.org/spec/BPMN/20100524/MODEL
 * Standards:
 * - Camunda 8 (Zeebe) Engine Executable (zeebe:taskDefinition, zeebe:ioMapping)
 * - Camunda 7 Engine Executable (camunda:type="external", camunda:topic)
 * Output adheres to Camunda Modeler 5.x / 8.x layout rules with horizontal Pools, 3 Swimlanes, and orthogonal DI coordinates.
 * T-25 (U-04): Consecutive duplicate node consolidation ([×N] badge), dynamic node sizing, and overflow prevention.
 */

export interface BpmnDiscoveredModuleFlow {
  moduleName: string;
  pagePath: string;
  inputs?: string[];
  apiMethod?: string;
  apiPath?: string;
  tableName?: string;
  persistenceProvenance?: 'DB_CATALOG_LIVE' | 'INFERRED';
  moduleId?: string; // e.g. "MOD-01"
  endpointId?: string; // e.g. "EP-01"
  entityId?: string; // e.g. "ENT-01"
  validationRuleId?: string; // e.g. "VR-01"
  businessAction?: string;
}

export interface BpmnGeneratorInput {
  poolName?: string;
  workflowTitle?: string;
  userStoryId?: string;
  businessRuleIds?: string[];
  laneUserTitle?: string;
  laneApiTitle?: string;
  laneDbTitle?: string;
  startEventName?: string;
  userTaskName?: string;
  gatewayTaskName?: string;
  serviceTaskName?: string;
  dbTaskName?: string;
  includePersistenceStep?: boolean;
  gatewayName?: string;
  endSuccessName?: string;
  endErrorName?: string;
  discoveredModules?: BpmnDiscoveredModuleFlow[];
}

const escapeXml = (str: string): string =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

/**
 * Computes dynamic width and height for BPMN task nodes to avoid text overflow or clipping on 1280px viewports.
 * Enforces minimum width 150px and maximum 240px, with line wrapping height calculation.
 */
export function computeTaskDimensions(labels: string[]): { width: number; height: number } {
  let maxLen = 0;
  let maxWordLen = 0;
  for (const raw of labels) {
    const label = String(raw || '').trim();
    if (!label) continue;
    maxLen = Math.max(maxLen, label.length);
    const words = label.split(/[\s_\-/.:,;[\]()]+/);
    for (const w of words) {
      maxWordLen = Math.max(maxWordLen, w.length);
    }
  }

  // Minimum width 175px, up to 250px. Character width ~8px average at 12px font
  const wordWidthNeeded = Math.ceil(maxWordLen * 8.5 + 36);
  const totalWidthNeeded = Math.ceil((maxLen / 2.0) * 8 + 36);
  const width = Math.max(175, Math.min(250, Math.max(wordWidthNeeded, totalWidthNeeded)));

  // Compute height based on number of wrapped lines at this width
  const charsPerLine = Math.max(14, Math.floor((width - 24) / 7.5));
  const estimatedLines = Math.max(2, Math.ceil(maxLen / charsPerLine));
  const height = Math.max(76, Math.min(96, estimatedLines * 20 + 24));

  return { width, height };
}

interface NormalizedModuleFlow {
  moduleName: string;
  pagePath: string;
  inputs?: string[];
  apiMethod: string;
  apiPath: string;
  tableName: string;
  hasExplicitApiMethod: boolean;
  hasMutatingApiMethod: boolean;
  persistenceProvenance?: 'DB_CATALOG_LIVE' | 'INFERRED';
  count: number;
  moduleId?: string;
  endpointId?: string;
  entityId?: string;
  validationRuleId?: string;
  businessAction?: string;
}

interface ModuleGroup {
  tableName: string;
  shouldPersist: boolean;
  persistenceProvenance?: 'DB_CATALOG_LIVE' | 'INFERRED';
  totalPersistCount: number;
  modules: NormalizedModuleFlow[];
}

export function generateCanonicalBpmn2Xml(input: BpmnGeneratorInput = {}): string {
  const poolName = escapeXml(input.poolName || 'Workflow Pool');
  const userStoryId = escapeXml(input.userStoryId || 'REQ-US-01');
  const brList = escapeXml(
    input.businessRuleIds && input.businessRuleIds.length > 0
      ? input.businessRuleIds.join(', ')
      : 'BR-01, VR-01'
  );

  const laneUser = escapeXml(input.laneUserTitle || 'UI Layer (DOM)');
  const laneApi = escapeXml(input.laneApiTitle || 'API & Service');
  const laneDb = escapeXml(input.laneDbTitle || 'Persistence (inferred)');

  const startName = escapeXml(input.startEventName || 'User Ingress');
  const userTaskName = escapeXml(input.userTaskName || `Client Form Dispatch [${userStoryId}]`);
  const gatewayTaskName = escapeXml(input.gatewayTaskName || 'Validate Contract (inferred)');
  const serviceTaskName = escapeXml(input.serviceTaskName || `Evaluate Invariants [${brList}]`);
  const dbTaskName = escapeXml(input.dbTaskName || 'Persistence Step (inferred)');
  const gatewayName = escapeXml(input.gatewayName || 'Contract Valid?');
  const endSuccessName = escapeXml(input.endSuccessName || 'Success Response (inferred)');
  const endErrorName = escapeXml(input.endErrorName || 'Rejection Response (inferred)');

  const rawModules = (input.discoveredModules || []).filter((m) => m.moduleName || m.pagePath);

  if (rawModules.length > 0) {
    // 1. Collapse consecutive identical modules into one with count multiplier
    const collapsedModules: NormalizedModuleFlow[] = [];
    for (const m of rawModules) {
      const modName = (m.moduleName || m.pagePath || '').trim();
      const pagePath = (m.pagePath || '').trim();
      const hasExplicitApiMethod = Boolean(m.apiMethod && m.apiMethod.trim());
      const apiMethod = (m.apiMethod || 'GET').trim();
      const hasMutatingApiMethod = /^(POST|PUT|PATCH|DELETE)$/i.test(apiMethod);
      const apiPath = m.apiPath || pagePath || '/';
      const tableName = (m.tableName || '').trim();

      const prev = collapsedModules[collapsedModules.length - 1];
      if (
        prev &&
        prev.moduleName.toLowerCase() === modName.toLowerCase() &&
        prev.pagePath.toLowerCase() === pagePath.toLowerCase() &&
        prev.tableName.toLowerCase() === tableName.toLowerCase()
      ) {
        prev.count += 1;
        prev.hasMutatingApiMethod = prev.hasMutatingApiMethod || hasMutatingApiMethod;
        prev.hasExplicitApiMethod = prev.hasExplicitApiMethod && hasExplicitApiMethod;
        if (!prev.persistenceProvenance && m.persistenceProvenance) {
          prev.persistenceProvenance = m.persistenceProvenance;
        }
      } else {
        collapsedModules.push({
          moduleName: modName,
          pagePath,
          inputs: m.inputs,
          apiMethod,
          apiPath,
          tableName,
          hasExplicitApiMethod,
          hasMutatingApiMethod,
          persistenceProvenance: m.persistenceProvenance,
          count: 1,
          moduleId: m.moduleId,
          endpointId: m.endpointId,
          entityId: m.entityId,
          validationRuleId: m.validationRuleId,
          businessAction: m.businessAction,
        });
      }
    }

    const canModulePersist = (mod: NormalizedModuleFlow): boolean =>
      Boolean(mod.tableName) && (mod.hasExplicitApiMethod ? mod.hasMutatingApiMethod : true);

    // 2. Group consecutive persistent modules sharing the same tableName to deduplicate DB tasks (T-25 / U-04)
    const groups: ModuleGroup[] = [];
    for (const mod of collapsedModules) {
      const prevGroup = groups[groups.length - 1];
      const modPersist = canModulePersist(mod);
      if (
        prevGroup &&
        prevGroup.shouldPersist &&
        modPersist &&
        prevGroup.tableName.toLowerCase() === mod.tableName.toLowerCase()
      ) {
        prevGroup.modules.push(mod);
        prevGroup.totalPersistCount += mod.count;
        if (mod.persistenceProvenance === 'INFERRED') {
          prevGroup.persistenceProvenance = 'INFERRED';
        }
      } else {
        groups.push({
          tableName: mod.tableName,
          shouldPersist: modPersist,
          persistenceProvenance: mod.persistenceProvenance,
          totalPersistCount: modPersist ? mod.count : 0,
          modules: [mod],
        });
      }
    }

    // Auth node dimensions
    const authDim = computeTaskDimensions([userTaskName, gatewayTaskName]);
    const authX = 190;
    const authWidth = authDim.width;
    const authHeight = authDim.height;
    const startModX = authX + authWidth + 50;

    const uiFlowNodeRefs: string[] = ['StartEvent_Trigger', 'UserTask_Interaction'];
    const apiFlowNodeRefs: string[] = ['ServiceTask_GatewayAuth'];
    const dbFlowNodeRefs: string[] = [];

    const processElements: string[] = [];
    const sequenceFlows: string[] = [];
    const diShapes: string[] = [];
    const diEdges: string[] = [];

    // Base sequence flows
    sequenceFlows.push(
      `<bpmn:sequenceFlow id="Flow_StartToUserTask" sourceRef="StartEvent_Trigger" targetRef="UserTask_Interaction" />`,
      `<bpmn:sequenceFlow id="Flow_UserTaskToGatewayAuth" sourceRef="UserTask_Interaction" targetRef="ServiceTask_GatewayAuth" />`
    );

    const authCenterX = authX + Math.round(authWidth / 2);
    diEdges.push(
      `<bpmndi:BPMNEdge id="Flow_StartToUserTask_di" bpmnElement="Flow_StartToUserTask"><di:waypoint x="156" y="110" /><di:waypoint x="${authX}" y="110" /></bpmndi:BPMNEdge>`,
      `<bpmndi:BPMNEdge id="Flow_UserTaskToGatewayAuth_di" bpmnElement="Flow_UserTaskToGatewayAuth"><di:waypoint x="${authCenterX}" y="${70 + authHeight}" /><di:waypoint x="${authCenterX}" y="225" /></bpmndi:BPMNEdge>`
    );

    const totalCollapsedModules = collapsedModules.length;
    let currentX = startModX;
    let globalModIdx = 0;
    let prevExitNodeId = 'ServiceTask_GatewayAuth';
    let prevExitCoords: { x: number; y: number } = { x: authX + authWidth, y: 225 + Math.round(authHeight / 2) };

    groups.forEach((group, groupIdx) => {
      const groupDbBadge = group.totalPersistCount > 1 ? ` [×${group.totalPersistCount}]` : '';
      const inferredTag =
        group.persistenceProvenance === 'INFERRED' && !group.tableName.includes('[INFERRED]')
          ? ' [INFERRED]'
          : '';
      const dbLabel = group.shouldPersist
        ? escapeXml(`Persist: ${group.tableName}${inferredTag}${groupDbBadge}`)
        : '';
      const dbTaskId = `ServiceTask_Db_Group_${groupIdx}`;
      if (group.shouldPersist) {
        dbFlowNodeRefs.push(dbTaskId);
      }

      const groupStartGlobalIdx = globalModIdx;
      const groupEndGlobalIdx = groupStartGlobalIdx + group.modules.length - 1;
      const groupExitFlowId =
        groupEndGlobalIdx < totalCollapsedModules - 1
          ? `Flow_In_UserTask_Mod_${groupEndGlobalIdx + 1}`
          : 'Flow_LastDbToGateway';

      // Track columns in this group
      const groupColData: Array<{
        colX: number;
        width: number;
        height: number;
        uId: string;
        sId: string;
      }> = [];

      group.modules.forEach((mod, modInGroupIdx) => {
        const modCountBadge = mod.count > 1 ? ` [×${mod.count}]` : '';
        const modLabel = escapeXml(`${mod.moduleName || mod.pagePath || `Module ${globalModIdx + 1}`}${modCountBadge}`);
        const apiLabel = escapeXml(`${mod.apiMethod || 'GET'} ${mod.apiPath || mod.pagePath || '/'}${modCountBadge}`);
        const usRef = `REQ-US-${String(globalModIdx + 1).padStart(2, '0')}`;

        const uId = `UserTask_Mod_${globalModIdx}`;
        const sId = `ServiceTask_Mod_${globalModIdx}`;
        uiFlowNodeRefs.push(uId);
        apiFlowNodeRefs.push(sId);

        const colDim = computeTaskDimensions(dbLabel ? [modLabel, apiLabel, dbLabel] : [modLabel, apiLabel]);
        const colWidth = colDim.width;
        const colHeight = colDim.height;
        const colX = currentX;
        currentX += colWidth + 50;

        groupColData.push({ colX, width: colWidth, height: colHeight, uId, sId });

        const refModId = mod.moduleId || `MOD-${String(globalModIdx + 1).padStart(2, '0')}`;
        const refEpId = mod.endpointId || `EP-${String(globalModIdx + 1).padStart(2, '0')}`;
        const actionSuffix = mod.businessAction ? ` - ${escapeXml(mod.businessAction)}` : '';
        const isLastInGroup = modInGroupIdx === group.modules.length - 1;
        const sOutgoingFlowId = !isLastInGroup
          ? `Flow_In_UserTask_Mod_${globalModIdx + 1}`
          : group.shouldPersist
          ? `Flow_Out_${sId}`
          : groupExitFlowId;

        processElements.push(`
    <bpmn:userTask id="${uId}" name="${modLabel} UI [${usRef}]${actionSuffix}" data-ref-id="${escapeXml(refModId)}">
      <bpmn:documentation>Interactive flow for ${modLabel} (${escapeXml(mod.pagePath)})</bpmn:documentation>
      <bpmn:incoming>Flow_In_${uId}</bpmn:incoming>
      <bpmn:outgoing>Flow_${uId}_To_${sId}</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:serviceTask id="${sId}" name="${apiLabel}" camunda:type="external" camunda:topic="mod-${globalModIdx}-api" data-ref-id="${escapeXml(refEpId)}">
      <bpmn:extensionElements>
        <zeebe:taskDefinition type="mod-${globalModIdx}-api" retries="3" />
      </bpmn:extensionElements>
      <bpmn:documentation>Service contract handler for ${modLabel}</bpmn:documentation>
      <bpmn:incoming>Flow_${uId}_To_${sId}</bpmn:incoming>
      <bpmn:outgoing>${sOutgoingFlowId}</bpmn:outgoing>
    </bpmn:serviceTask>`);

        diShapes.push(
          `<bpmndi:BPMNShape id="${uId}_di" bpmnElement="${uId}"><dc:Bounds x="${colX}" y="70" width="${colWidth}" height="${colHeight}" /></bpmndi:BPMNShape>`,
          `<bpmndi:BPMNShape id="${sId}_di" bpmnElement="${sId}"><dc:Bounds x="${colX}" y="225" width="${colWidth}" height="${colHeight}" /></bpmndi:BPMNShape>`
        );

        // Connect previous exit node to this module's UI
        const inFlowId = `Flow_In_${uId}`;
        sequenceFlows.push(`<bpmn:sequenceFlow id="${inFlowId}" sourceRef="${prevExitNodeId}" targetRef="${uId}" />`);

        const midX = Math.round((prevExitCoords.x + colX) / 2);
        const uiCenterY = 70 + Math.round(colHeight / 2);
        diEdges.push(
          `<bpmndi:BPMNEdge id="${inFlowId}_di" bpmnElement="${inFlowId}"><di:waypoint x="${prevExitCoords.x}" y="${prevExitCoords.y}" /><di:waypoint x="${midX}" y="${prevExitCoords.y}" /><di:waypoint x="${midX}" y="${uiCenterY}" /><di:waypoint x="${colX}" y="${uiCenterY}" /></bpmndi:BPMNEdge>`
        );

        // Intra-module UI -> API flow
        const uiToApiFlowId = `Flow_${uId}_To_${sId}`;
        sequenceFlows.push(`<bpmn:sequenceFlow id="${uiToApiFlowId}" sourceRef="${uId}" targetRef="${sId}" />`);
        const colCenterX = colX + Math.round(colWidth / 2);
        diEdges.push(
          `<bpmndi:BPMNEdge id="${uiToApiFlowId}_di" bpmnElement="${uiToApiFlowId}"><di:waypoint x="${colCenterX}" y="${70 + colHeight}" /><di:waypoint x="${colCenterX}" y="225" /></bpmndi:BPMNEdge>`
        );

        // Update previous exit to this module's API
        prevExitNodeId = sId;
        prevExitCoords = { x: colX + colWidth, y: 225 + Math.round(colHeight / 2) };
        globalModIdx++;
      });

      if (group.shouldPersist) {
        // Position the consolidated DB task under the last column of this group
        const lastCol = groupColData[groupColData.length - 1];
        const dbDim = computeTaskDimensions([dbLabel]);
        const dbWidth = Math.max(lastCol.width, dbDim.width);
        const dbHeight = Math.max(lastCol.height, dbDim.height);
        const dbX = lastCol.colX;
        const dbY = 380;

        const refEntId = group.modules[0]?.entityId || `ENT-${String(groupIdx + 1).padStart(2, '0')}`;
        processElements.push(`
    <bpmn:serviceTask id="${dbTaskId}" name="${dbLabel}" camunda:type="external" camunda:topic="db-group-${groupIdx}" data-ref-id="${escapeXml(refEntId)}">
      <bpmn:extensionElements>
        <zeebe:taskDefinition type="db-group-${groupIdx}" retries="2" />
      </bpmn:extensionElements>
      <bpmn:documentation>Database persistence transaction for ${dbLabel}</bpmn:documentation>
      <bpmn:incoming>Flow_Out_${lastCol.sId}</bpmn:incoming>
      <bpmn:outgoing>${groupExitFlowId}</bpmn:outgoing>
    </bpmn:serviceTask>`);

        diShapes.push(
          `<bpmndi:BPMNShape id="${dbTaskId}_di" bpmnElement="${dbTaskId}"><dc:Bounds x="${dbX}" y="${dbY}" width="${dbWidth}" height="${dbHeight}" /></bpmndi:BPMNShape>`
        );

        // Connect last module API to the consolidated DB task
        const apiToDbFlowId = `Flow_Out_${lastCol.sId}`;
        sequenceFlows.push(`<bpmn:sequenceFlow id="${apiToDbFlowId}" sourceRef="${lastCol.sId}" targetRef="${dbTaskId}" />`);
        const lastColCenterX = lastCol.colX + Math.round(lastCol.width / 2);
        diEdges.push(
          `<bpmndi:BPMNEdge id="${apiToDbFlowId}_di" bpmnElement="${apiToDbFlowId}"><di:waypoint x="${lastColCenterX}" y="${225 + lastCol.height}" /><di:waypoint x="${lastColCenterX}" y="${dbY}" /></bpmndi:BPMNEdge>`
        );

        // Set DB task as exit for this group
        prevExitNodeId = dbTaskId;
        prevExitCoords = { x: dbX + dbWidth, y: dbY + Math.round(dbHeight / 2) };
      }
    });

    const persistGroupCount = groups.filter((g) => g.shouldPersist).length;

    // Decision Gateway & End Events
    const gwX = currentX + 10;
    const poolWidth = Math.max(1100, gwX + 220);
    const laneWidth = poolWidth - 30;

    uiFlowNodeRefs.push('EndEvent_ErrorFeedback');
    apiFlowNodeRefs.push('Gateway_ValidationDecision');
    dbFlowNodeRefs.push('EndEvent_Success');

    // Final edge from last exit node (DB task or read-only API task) to Gateway
    const lastDbToGwFlowId = 'Flow_LastDbToGateway';
    sequenceFlows.push(`<bpmn:sequenceFlow id="${lastDbToGwFlowId}" sourceRef="${prevExitNodeId}" targetRef="Gateway_ValidationDecision" />`);

    const midGwX = Math.round((prevExitCoords.x + gwX) / 2);
    diEdges.push(
      `<bpmndi:BPMNEdge id="${lastDbToGwFlowId}_di" bpmnElement="${lastDbToGwFlowId}"><di:waypoint x="${prevExitCoords.x}" y="${prevExitCoords.y}" /><di:waypoint x="${midGwX}" y="${prevExitCoords.y}" /><di:waypoint x="${midGwX}" y="260" /><di:waypoint x="${gwX}" y="260" /></bpmndi:BPMNEdge>`
    );

    return `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"
  xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
  xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
  xmlns:di="http://www.omg.org/spec/DD/20100524/DI"
  xmlns:camunda="http://camunda.org/schema/1.0/bpmn"
  xmlns:zeebe="http://camunda.org/schema/zeebe/1.0"
  xmlns:modeler="http://camunda.org/schema/modeler/1.0"
  id="Definitions_PipelineOrchestrator"
  targetNamespace="http://bpmn.io/schema/bpmn"
  exporter="OneSpec SDLC Studio"
  exporterVersion="2.2.0"
  modeler:executionPlatform="Camunda Cloud"
  modeler:executionPlatformVersion="8.5.0">

  <bpmn:collaboration id="Collaboration_WorkflowOrchestrator">
    <bpmn:participant id="Participant_Engine" name="${poolName} (${persistGroupCount} DB Entity Group / ${collapsedModules.length} Modules)" processRef="Process_PipelineWorkflow" />
  </bpmn:collaboration>

  <bpmn:process id="Process_PipelineWorkflow" isExecutable="true">
    <bpmn:laneSet id="LaneSet_Orchestrator">
      <bpmn:lane id="Lane_UI" name="${laneUser}">
        ${uiFlowNodeRefs.map((id) => `<bpmn:flowNodeRef>${id}</bpmn:flowNodeRef>`).join('\n        ')}
      </bpmn:lane>
      <bpmn:lane id="Lane_API" name="${laneApi}">
        ${apiFlowNodeRefs.map((id) => `<bpmn:flowNodeRef>${id}</bpmn:flowNodeRef>`).join('\n        ')}
      </bpmn:lane>
      <bpmn:lane id="Lane_DB" name="${laneDb}">
        ${dbFlowNodeRefs.map((id) => `<bpmn:flowNodeRef>${id}</bpmn:flowNodeRef>`).join('\n        ')}
      </bpmn:lane>
    </bpmn:laneSet>

    <bpmn:startEvent id="StartEvent_Trigger" name="${startName}">
      <bpmn:outgoing>Flow_StartToUserTask</bpmn:outgoing>
    </bpmn:startEvent>
    <bpmn:userTask id="UserTask_Interaction" name="${userTaskName}" data-ref-id="MOD-00">
      <bpmn:documentation>Initial ingress &amp; authentication surface (${userStoryId}).</bpmn:documentation>
      <bpmn:incoming>Flow_StartToUserTask</bpmn:incoming>
      <bpmn:outgoing>Flow_UserTaskToGatewayAuth</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:serviceTask id="ServiceTask_GatewayAuth" name="${gatewayTaskName}" camunda:type="external" camunda:topic="gateway-auth" data-ref-id="EP-00">
      <bpmn:extensionElements>
        <zeebe:taskDefinition type="gateway-auth" retries="3" />
      </bpmn:extensionElements>
      <bpmn:incoming>Flow_UserTaskToGatewayAuth</bpmn:incoming>
      <bpmn:outgoing>Flow_In_UserTask_Mod_0</bpmn:outgoing>
    </bpmn:serviceTask>
    ${processElements.join('\n')}
    <bpmn:exclusiveGateway id="Gateway_ValidationDecision" name="${gatewayName}">
      <bpmn:incoming>Flow_LastDbToGateway</bpmn:incoming>
      <bpmn:outgoing>Flow_DecisionHappyPath</bpmn:outgoing>
      <bpmn:outgoing>Flow_DecisionNegativePath</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:endEvent id="EndEvent_Success" name="${endSuccessName}">
      <bpmn:incoming>Flow_DecisionHappyPath</bpmn:incoming>
    </bpmn:endEvent>
    <bpmn:endEvent id="EndEvent_ErrorFeedback" name="${endErrorName}">
      <bpmn:incoming>Flow_DecisionNegativePath</bpmn:incoming>
    </bpmn:endEvent>

    ${sequenceFlows.join('\n    ')}
    <bpmn:sequenceFlow id="Flow_DecisionHappyPath" name="[YES: VALID]" sourceRef="Gateway_ValidationDecision" targetRef="EndEvent_Success" />
    <bpmn:sequenceFlow id="Flow_DecisionNegativePath" name="[NO: REJECT]" sourceRef="Gateway_ValidationDecision" targetRef="EndEvent_ErrorFeedback" />
  </bpmn:process>

  <bpmndi:BPMNDiagram id="BPMNDiagram_Orchestrator">
    <bpmndi:BPMNPlane id="BPMNPlane_Orchestrator" bpmnElement="Collaboration_WorkflowOrchestrator">
      <bpmndi:BPMNShape id="Participant_Engine_di" bpmnElement="Participant_Engine" isHorizontal="true">
        <dc:Bounds x="60" y="40" width="${poolWidth}" height="460" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_UI_di" bpmnElement="Lane_UI" isHorizontal="true">
        <dc:Bounds x="90" y="40" width="${laneWidth}" height="150" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_API_di" bpmnElement="Lane_API" isHorizontal="true">
        <dc:Bounds x="90" y="190" width="${laneWidth}" height="155" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_DB_di" bpmnElement="Lane_DB" isHorizontal="true">
        <dc:Bounds x="90" y="345" width="${laneWidth}" height="155" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="StartEvent_Trigger_di" bpmnElement="StartEvent_Trigger">
        <dc:Bounds x="120" y="92" width="36" height="36" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="UserTask_Interaction_di" bpmnElement="UserTask_Interaction">
        <dc:Bounds x="${authX}" y="70" width="${authWidth}" height="${authHeight}" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="ServiceTask_GatewayAuth_di" bpmnElement="ServiceTask_GatewayAuth">
        <dc:Bounds x="${authX}" y="225" width="${authWidth}" height="${authHeight}" />
      </bpmndi:BPMNShape>
      ${diShapes.join('\n      ')}
      <bpmndi:BPMNShape id="Gateway_ValidationDecision_di" bpmnElement="Gateway_ValidationDecision" isMarkerVisible="true">
        <dc:Bounds x="${gwX}" y="235" width="50" height="50" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="EndEvent_Success_di" bpmnElement="EndEvent_Success">
        <dc:Bounds x="${gwX + 130}" y="400" width="36" height="36" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="EndEvent_ErrorFeedback_di" bpmnElement="EndEvent_ErrorFeedback">
        <dc:Bounds x="${gwX + 130}" y="92" width="36" height="36" />
      </bpmndi:BPMNShape>
      ${diEdges.join('\n      ')}
      <bpmndi:BPMNEdge id="Flow_DecisionHappyPath_di" bpmnElement="Flow_DecisionHappyPath">
        <di:waypoint x="${gwX + 50}" y="260" />
        <di:waypoint x="${gwX + 90}" y="260" />
        <di:waypoint x="${gwX + 90}" y="418" />
        <di:waypoint x="${gwX + 130}" y="418" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_DecisionNegativePath_di" bpmnElement="Flow_DecisionNegativePath">
        <di:waypoint x="${gwX + 25}" y="235" />
        <di:waypoint x="${gwX + 25}" y="110" />
        <di:waypoint x="${gwX + 130}" y="110" />
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;
  }

  // Fallback single-flow process with dynamic task dimensions
  const includeDbCommit = input.includePersistenceStep !== false;
  const userDim = computeTaskDimensions([userTaskName]);
  const authDim = computeTaskDimensions([gatewayTaskName]);
  const valDim = computeTaskDimensions([serviceTaskName]);
  const dbDim = computeTaskDimensions([dbTaskName]);

  const userW = userDim.width;
  const userH = userDim.height;
  const authW = authDim.width;
  const authH = authDim.height;
  const valW = valDim.width;
  const valH = valDim.height;
  const dbW = dbDim.width;
  const dbH = dbDim.height;

  const authX = 220;
  const valX = authX + Math.max(authW, userW) + 50;
  const gwX = valX + valW + 50;
  const dbX = gwX + 90;
  const endSuccessX = includeDbCommit ? dbX + dbW + 40 : gwX + 130;
  const poolW = Math.max(1050, endSuccessX + 120);
  const laneW = poolW - 30;

  return `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"
  xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
  xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
  xmlns:di="http://www.omg.org/spec/DD/20100524/DI"
  xmlns:camunda="http://camunda.org/schema/1.0/bpmn"
  xmlns:zeebe="http://camunda.org/schema/zeebe/1.0"
  xmlns:modeler="http://camunda.org/schema/modeler/1.0"
  id="Definitions_PipelineOrchestrator"
  targetNamespace="http://bpmn.io/schema/bpmn"
  exporter="OneSpec SDLC Studio"
  exporterVersion="2.2.0"
  modeler:executionPlatform="Camunda Cloud"
  modeler:executionPlatformVersion="8.5.0">

  <bpmn:collaboration id="Collaboration_WorkflowOrchestrator">
    <bpmn:participant id="Participant_Engine" name="${poolName}" processRef="Process_PipelineWorkflow" />
  </bpmn:collaboration>

  <bpmn:process id="Process_PipelineWorkflow" isExecutable="true">
    <bpmn:laneSet id="LaneSet_Orchestrator">
      <!-- Lane 1: Client Presentation Layer -->
      <bpmn:lane id="Lane_UI" name="${laneUser}">
        <bpmn:flowNodeRef>StartEvent_Trigger</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>UserTask_Interaction</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>EndEvent_ErrorFeedback</bpmn:flowNodeRef>
      </bpmn:lane>

      <!-- Lane 2: API Gateway & Service Invariants -->
      <bpmn:lane id="Lane_API" name="${laneApi}">
        <bpmn:flowNodeRef>ServiceTask_GatewayAuth</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>ServiceTask_BackendValidation</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_ValidationDecision</bpmn:flowNodeRef>
      </bpmn:lane>

      <!-- Lane 3: Persistence Layer -->
      <bpmn:lane id="Lane_DB" name="${laneDb}">
        ${includeDbCommit ? '<bpmn:flowNodeRef>ServiceTask_DbCommit</bpmn:flowNodeRef>\n        ' : ''}<bpmn:flowNodeRef>EndEvent_Success</bpmn:flowNodeRef>
      </bpmn:lane>
    </bpmn:laneSet>

    <!-- Start Event -->
    <bpmn:startEvent id="StartEvent_Trigger" name="${startName}">
      <bpmn:outgoing>Flow_StartToUserTask</bpmn:outgoing>
    </bpmn:startEvent>

    <!-- User Task in Lane 1 -->
    <bpmn:userTask id="UserTask_Interaction" name="${userTaskName}" data-ref-id="MOD-01">
      <bpmn:documentation>Client surface interaction linked to ${userStoryId}.</bpmn:documentation>
      <bpmn:incoming>Flow_StartToUserTask</bpmn:incoming>
      <bpmn:outgoing>Flow_UserTaskToGatewayAuth</bpmn:outgoing>
    </bpmn:userTask>

    <!-- Service Task 1 in Lane 2: API Gateway Ingress (Camunda 8 Zeebe + Camunda 7 Dual-Engine) -->
    <bpmn:serviceTask id="ServiceTask_GatewayAuth" name="${gatewayTaskName}" camunda:type="external" camunda:topic="gateway-auth" data-ref-id="EP-01">
      <bpmn:extensionElements>
        <zeebe:taskDefinition type="gateway-auth" retries="3" />
        <zeebe:ioMapping>
          <zeebe:input source="= request.headers" target="headers" />
          <zeebe:output source="= authStatus" target="authStatus" />
        </zeebe:ioMapping>
      </bpmn:extensionElements>
      <bpmn:documentation>Validates request signature, bearer token, and JSON schema.</bpmn:documentation>
      <bpmn:incoming>Flow_UserTaskToGatewayAuth</bpmn:incoming>
      <bpmn:outgoing>Flow_GatewayToValidation</bpmn:outgoing>
    </bpmn:serviceTask>

    <!-- Service Task 2 in Lane 2: Domain Logic Invariant Evaluation (Camunda 8 Zeebe + Camunda 7 Dual-Engine) -->
    <bpmn:serviceTask id="ServiceTask_BackendValidation" name="${serviceTaskName}" camunda:type="external" camunda:topic="invariant-engine" data-ref-id="VR-01">
      <bpmn:extensionElements>
        <zeebe:taskDefinition type="invariant-engine" retries="3" />
        <zeebe:ioMapping>
          <zeebe:input source="= request.body" target="payload" />
          <zeebe:output source="= validationResult" target="validationResult" />
        </zeebe:ioMapping>
      </bpmn:extensionElements>
      <bpmn:documentation>Enforces business invariants (${brList}).</bpmn:documentation>
      <bpmn:incoming>Flow_GatewayToValidation</bpmn:incoming>
      <bpmn:outgoing>Flow_ValidationToDecision</bpmn:outgoing>
    </bpmn:serviceTask>

    <!-- Exclusive Gateway XOR in Lane 2 -->
    <bpmn:exclusiveGateway id="Gateway_ValidationDecision" name="${gatewayName}">
      <bpmn:incoming>Flow_ValidationToDecision</bpmn:incoming>
      <bpmn:outgoing>Flow_DecisionHappyPath</bpmn:outgoing>
      <bpmn:outgoing>Flow_DecisionNegativePath</bpmn:outgoing>
    </bpmn:exclusiveGateway>

    ${includeDbCommit ? `<!-- Service Task 3 in Lane 3: Inferred Persistence Step (Camunda 8 Zeebe + Camunda 7 Dual-Engine) -->
    <bpmn:serviceTask id="ServiceTask_DbCommit" name="${dbTaskName}" camunda:type="external" camunda:topic="persistence-engine" data-ref-id="ENT-01">
      <bpmn:extensionElements>
        <zeebe:taskDefinition type="persistence-engine" retries="2" />
        <zeebe:ioMapping>
          <zeebe:input source="= transaction.id" target="txId" />
          <zeebe:output source="= commitResult" target="commitResult" />
        </zeebe:ioMapping>
      </bpmn:extensionElements>
      <bpmn:documentation>Inferred persistence step; transaction/ACID guarantees and idempotency are not verified by discovery.</bpmn:documentation>
      <bpmn:incoming>Flow_DecisionHappyPath</bpmn:incoming>
      <bpmn:outgoing>Flow_DbToSuccess</bpmn:outgoing>
    </bpmn:serviceTask>` : ''}

    <!-- End Event 1: Success in Lane 3 -->
    <bpmn:endEvent id="EndEvent_Success" name="${endSuccessName}">
      <bpmn:incoming>${includeDbCommit ? 'Flow_DbToSuccess' : 'Flow_DecisionHappyPath'}</bpmn:incoming>
    </bpmn:endEvent>

    <!-- End Event 2: Constraint Rejection in Lane 1 -->
    <bpmn:endEvent id="EndEvent_ErrorFeedback" name="${endErrorName}">
      <bpmn:incoming>Flow_DecisionNegativePath</bpmn:incoming>
    </bpmn:endEvent>

    <!-- Sequence Flows -->
    <bpmn:sequenceFlow id="Flow_StartToUserTask" sourceRef="StartEvent_Trigger" targetRef="UserTask_Interaction" />
    <bpmn:sequenceFlow id="Flow_UserTaskToGatewayAuth" sourceRef="UserTask_Interaction" targetRef="ServiceTask_GatewayAuth" />
    <bpmn:sequenceFlow id="Flow_GatewayToValidation" sourceRef="ServiceTask_GatewayAuth" targetRef="ServiceTask_BackendValidation" />
    <bpmn:sequenceFlow id="Flow_ValidationToDecision" sourceRef="ServiceTask_BackendValidation" targetRef="Gateway_ValidationDecision" />
    <bpmn:sequenceFlow id="Flow_DecisionHappyPath" name="[YES: VALID]" sourceRef="Gateway_ValidationDecision" targetRef="${includeDbCommit ? 'ServiceTask_DbCommit' : 'EndEvent_Success'}" />
    <bpmn:sequenceFlow id="Flow_DecisionNegativePath" name="[NO: REJECT]" sourceRef="Gateway_ValidationDecision" targetRef="EndEvent_ErrorFeedback" />
    ${includeDbCommit ? '<bpmn:sequenceFlow id="Flow_DbToSuccess" sourceRef="ServiceTask_DbCommit" targetRef="EndEvent_Success" />' : ''}
  </bpmn:process>

  <bpmndi:BPMNDiagram id="BPMNDiagram_Orchestrator">
    <bpmndi:BPMNPlane id="BPMNPlane_Orchestrator" bpmnElement="Collaboration_WorkflowOrchestrator">
      <!-- Participant Pool Shape -->
      <bpmndi:BPMNShape id="Participant_Engine_di" bpmnElement="Participant_Engine" isHorizontal="true">
        <dc:Bounds x="60" y="40" width="${poolW}" height="555" />
      </bpmndi:BPMNShape>

      <!-- Lane 1: UI Shape -->
      <bpmndi:BPMNShape id="Lane_UI_di" bpmnElement="Lane_UI" isHorizontal="true">
        <dc:Bounds x="90" y="40" width="${laneW}" height="185" />
      </bpmndi:BPMNShape>

      <!-- Lane 2: API Gateway & Service Invariants Shape -->
      <bpmndi:BPMNShape id="Lane_API_di" bpmnElement="Lane_API" isHorizontal="true">
        <dc:Bounds x="90" y="225" width="${laneW}" height="185" />
      </bpmndi:BPMNShape>

      <!-- Lane 3: Persistence Shape -->
      <bpmndi:BPMNShape id="Lane_DB_di" bpmnElement="Lane_DB" isHorizontal="true">
        <dc:Bounds x="90" y="410" width="${laneW}" height="185" />
      </bpmndi:BPMNShape>

      <!-- Start Event (Lane 1) -->
      <bpmndi:BPMNShape id="StartEvent_Trigger_di" bpmnElement="StartEvent_Trigger">
        <dc:Bounds x="130" y="110" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="115" y="151" width="66" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>

      <!-- User Task (Lane 1) -->
      <bpmndi:BPMNShape id="UserTask_Interaction_di" bpmnElement="UserTask_Interaction">
        <dc:Bounds x="${authX}" y="88" width="${userW}" height="${userH}" />
      </bpmndi:BPMNShape>

      <!-- Service Task 1: Gateway Auth (Lane 2) -->
      <bpmndi:BPMNShape id="ServiceTask_GatewayAuth_di" bpmnElement="ServiceTask_GatewayAuth">
        <dc:Bounds x="${authX}" y="275" width="${authW}" height="${authH}" />
      </bpmndi:BPMNShape>

      <!-- Service Task 2: Backend Validation (Lane 2) -->
      <bpmndi:BPMNShape id="ServiceTask_BackendValidation_di" bpmnElement="ServiceTask_BackendValidation">
        <dc:Bounds x="${valX}" y="275" width="${valW}" height="${valH}" />
      </bpmndi:BPMNShape>

      <!-- Exclusive Gateway Decision (Lane 2) -->
      <bpmndi:BPMNShape id="Gateway_ValidationDecision_di" bpmnElement="Gateway_ValidationDecision" isMarkerVisible="true">
        <dc:Bounds x="${gwX}" y="285" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="${gwX - 10}" y="342" width="70" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>

      ${includeDbCommit ? `<!-- Service Task 3: DB Commit (Lane 3) -->
      <bpmndi:BPMNShape id="ServiceTask_DbCommit_di" bpmnElement="ServiceTask_DbCommit">
        <dc:Bounds x="${dbX}" y="460" width="${dbW}" height="${dbH}" />
      </bpmndi:BPMNShape>` : ''}

      <!-- End Event: Success (Lane 3) -->
      <bpmndi:BPMNShape id="EndEvent_Success_di" bpmnElement="EndEvent_Success">
        <dc:Bounds x="${endSuccessX}" y="482" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="${endSuccessX - 15}" y="525" width="66" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>

      <!-- End Event: Error Feedback (Lane 1) -->
      <bpmndi:BPMNShape id="EndEvent_ErrorFeedback_di" bpmnElement="EndEvent_ErrorFeedback">
        <dc:Bounds x="${endSuccessX}" y="110" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="${endSuccessX - 20}" y="151" width="76" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>

      <!-- Edges / Sequence Flows -->
      <bpmndi:BPMNEdge id="Flow_StartToUserTask_di" bpmnElement="Flow_StartToUserTask">
        <di:waypoint x="166" y="128" />
        <di:waypoint x="${authX}" y="128" />
      </bpmndi:BPMNEdge>

      <bpmndi:BPMNEdge id="Flow_UserTaskToGatewayAuth_di" bpmnElement="Flow_UserTaskToGatewayAuth">
        <di:waypoint x="${authX + Math.round(userW / 2)}" y="${88 + userH}" />
        <di:waypoint x="${authX + Math.round(userW / 2)}" y="275" />
      </bpmndi:BPMNEdge>

      <bpmndi:BPMNEdge id="Flow_GatewayToValidation_di" bpmnElement="Flow_GatewayToValidation">
        <di:waypoint x="${authX + authW}" y="${275 + Math.round(authH / 2)}" />
        <di:waypoint x="${valX}" y="${275 + Math.round(valH / 2)}" />
      </bpmndi:BPMNEdge>

      <bpmndi:BPMNEdge id="Flow_ValidationToDecision_di" bpmnElement="Flow_ValidationToDecision">
        <di:waypoint x="${valX + valW}" y="${275 + Math.round(valH / 2)}" />
        <di:waypoint x="${gwX}" y="310" />
      </bpmndi:BPMNEdge>

      <bpmndi:BPMNEdge id="Flow_DecisionHappyPath_di" bpmnElement="Flow_DecisionHappyPath">
        <di:waypoint x="${gwX + 50}" y="310" />
        <di:waypoint x="${includeDbCommit ? dbX - 25 : gwX + 90}" y="310" />
        <di:waypoint x="${includeDbCommit ? dbX - 25 : gwX + 90}" y="${includeDbCommit ? 460 + Math.round(dbH / 2) : 500}" />
        <di:waypoint x="${includeDbCommit ? dbX : endSuccessX}" y="${includeDbCommit ? 460 + Math.round(dbH / 2) : 500}" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="${dbX - 45}" y="370" width="65" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>

      <bpmndi:BPMNEdge id="Flow_DecisionNegativePath_di" bpmnElement="Flow_DecisionNegativePath">
        <di:waypoint x="${gwX + 25}" y="285" />
        <di:waypoint x="${gwX + 25}" y="128" />
        <di:waypoint x="${endSuccessX}" y="128" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="${gwX + 35}" y="190" width="70" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>

      ${includeDbCommit ? `<bpmndi:BPMNEdge id="Flow_DbToSuccess_di" bpmnElement="Flow_DbToSuccess">
        <di:waypoint x="${dbX + dbW}" y="${460 + Math.round(dbH / 2)}" />
        <di:waypoint x="${endSuccessX}" y="500" />
      </bpmndi:BPMNEdge>` : ''}
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;
}
