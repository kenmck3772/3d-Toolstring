
import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { ToolComponent, WellData, WellboreData, SurveyPoint, NotificationState, NotificationType, ActiveTab } from './types';
import { componentDB } from './data/componentDB';
import Header from './components/Header';
import LeftPanel from './components/LeftPanel';
import ThreeViewport from './components/ThreeViewport';
import RightPanel from './components/RightPanel';
import Notification from './components/Notification';

const App: React.FC = () => {
    const [toolString, setToolString] = useState<ToolComponent[]>([]);
    const [selectedComponent, setSelectedComponent] = useState<ToolComponent | null>(null);
    const [wellData, setWellData] = useState<WellData>({ tubingID: 2.875, nippleID: 2.313, whp: 1500 });
    const [wellboreData, setWellboreData] = useState<WellboreData>({
        casingOD: 7,
        casingID: 6.184,
        tubingOD: 3.5,
        tubingID: 2.992,
        tubingDepth: 8500,
        packerDepth: 8450,
        nippleProfile: 'XN',
        nippleDepth: 8300,
        perfTop: 8600,
        perfBottom: 8700,
        fluidDensity: 8.4,
        fluidType: 'Brine',
        viscosity: 1.2,
        surfaceTemp: 60,
        bottomHoleTemp: 180
    });
    const [surveyData, setSurveyData] = useState<SurveyPoint[]>([]);
    const [notification, setNotification] = useState<NotificationState>({ message: '', type: 'info', visible: false });
    const notificationTimer = useRef<number | null>(null);
    const importFileRef = useRef<HTMLInputElement>(null);
    
    const [showWellbore, setShowWellbore] = useState(true);
    const [showSchematic, setShowSchematic] = useState(true);
    const [showSurveyPath, setShowSurveyPath] = useState(true);

    const showNotification = useCallback((message: string, type: NotificationType = 'info') => {
        if (notificationTimer.current) {
            clearTimeout(notificationTimer.current);
        }
        setNotification({ message, type, visible: true });
        notificationTimer.current = window.setTimeout(() => {
            setNotification(prev => ({ ...prev, visible: false }));
        }, 4000);
    }, []);

    const handleAddComponent = useCallback((componentId: string) => {
        const newComp = componentDB[componentId];
        if (!newComp) {
            showNotification(`Error: Component '${componentId}' not in DB.`, 'error');
            return;
        }

        let isValid = false;
        let connectionType = 'thread';

        if (toolString.length === 0) {
            if (newComp.topConnection.startsWith('wire-') || newComp.topConnection.startsWith('bar-')) {
                isValid = true;
            } else {
                showNotification('Assembly must start with a Rope Socket or Bar Socket.', 'error');
                return;
            }
        } else {
            const lastComp = toolString[toolString.length - 1];
            if (newComp.topConnection.replace('-Box', '') === lastComp.bottomConnection.replace('-Pin', '')) {
                if (lastComp.bottomConnection.endsWith('-Pin') && newComp.topConnection.endsWith('-Box')) {
                    isValid = true;
                    connectionType = 'thread';
                }
            }
            if (!isValid && newComp.latchMechanism && lastComp.latchProfile) {
                if (newComp.latchMechanism === lastComp.latchProfile) {
                    isValid = true;
                    connectionType = 'latch';
                }
            }

            if (!isValid) {
                const lastConn = lastComp.bottomConnection || lastComp.latchProfile;
                const newConn = newComp.topConnection || newComp.latchMechanism;
                showNotification(`Connection Mismatch: Cannot connect ${newConn} (new) to ${lastConn} (last).`, 'error');
                return;
            }
        }

        if (newComp.maxOD > wellData.nippleID) {
            showNotification(`Warning: ${newComp.name} OD (${newComp.maxOD}") exceeds Min. Nipple ID (${wellData.nippleID}").`, 'warn');
        } else if (newComp.maxOD > wellData.tubingID) {
            showNotification(`Warning: ${newComp.name} OD (${newComp.maxOD}") exceeds Tubing ID (${wellData.tubingID}").`, 'warn');
        }

        setToolString(prev => [...prev, newComp]);
        if (connectionType === 'latch') {
            showNotification(`Successfully latched ${newComp.name} onto ${toolString[toolString.length - 1].name}.`, 'success');
        }
    }, [toolString, wellData, showNotification]);
    
    const handleClearString = useCallback(() => {
        setToolString([]);
        setSelectedComponent(null);
        showNotification('Tool string cleared.', 'success');
    }, [showNotification]);

    useEffect(() => {
        if (selectedComponent && !toolString.find(c => c.id === selectedComponent.id)) {
            setSelectedComponent(null);
        }
    }, [toolString, selectedComponent]);

    const handleExport = useCallback(() => {
        if (toolString.length === 0) {
            showNotification('Nothing to export. Tool string is empty.', 'error');
            return;
        }
        const data = {
            toolString,
            wellData,
            wellboreData,
            surveyData,
            timestamp: new Date().toISOString()
        };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `tool-string-${Date.now()}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showNotification('Tool string exported successfully.', 'success');
    }, [toolString, wellData, wellboreData, surveyData, showNotification]);

    const handleImportClick = () => {
        importFileRef.current?.click();
    };

    const handleFileImport = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const text = e.target?.result;
                if (typeof text !== 'string') throw new Error("Invalid file content");
                const data = JSON.parse(text);
                
                handleClearString();

                if (data.wellData) setWellData(data.wellData);
                if (data.wellboreData) setWellboreData(data.wellboreData);
                if (data.surveyData) setSurveyData(data.surveyData);
                if (data.toolString) setToolString(data.toolString);
                
                showNotification('Tool string imported successfully.', 'success');
            } catch (error) {
                showNotification('Error importing file. Invalid format.', 'error');
            }
        };
        reader.readAsText(file);
        event.target.value = ''; // Reset file input
    };

    const dashboardCalculations = useMemo(() => {
        const wireArea = 0.0092; // Cross-sectional area for 0.108" wire
        let totalWeight = 0;
        let totalLength = 0;

        toolString.forEach(comp => {
            totalWeight += comp.weight;
            totalLength += comp.length;
        });

        const pressureAreaForce = wellData.whp * wireArea;
        const weightDelta = totalWeight - pressureAreaForce;

        return { totalWeight, totalLength, pressureAreaForce, weightDelta };
    }, [toolString, wellData.whp]);

    return (
        <div className="bg-gray-900 text-gray-200 flex flex-col h-screen overflow-hidden font-sans">
            <Header onExport={handleExport} onImport={handleImportClick} onClear={handleClearString} />
            <main className="flex-1 grid grid-cols-1 md:grid-cols-4 gap-4 p-4 overflow-hidden">
                <LeftPanel
                    wellData={wellData}
                    setWellData={setWellData}
                    wellboreData={wellboreData}
                    setWellboreData={setWellboreData}
                    surveyData={surveyData}
                    setSurveyData={setSurveyData}
                    onAddComponent={handleAddComponent}
                    showNotification={showNotification}
                    toolString={toolString}
                />
                <ThreeViewport
                    toolString={toolString}
                    wellData={wellData}
                    wellboreData={wellboreData}
                    surveyData={surveyData}
                    showWellbore={showWellbore}
                    showSchematic={showSchematic}
                    showSurveyPath={showSurveyPath}
                    onShowWellboreChange={setShowWellbore}
                    onShowSchematicChange={setShowSchematic}
                    onShowSurveyPathChange={setShowSurveyPath}
                    selectedComponent={selectedComponent}
                    onSelectComponent={setSelectedComponent}
                />
                <RightPanel
                    toolString={toolString}
                    dashboardCalculations={dashboardCalculations}
                    selectedComponent={selectedComponent}
                    onSelectComponent={setSelectedComponent}
                />
            </main>
            <Notification notification={notification} />
            <input type="file" ref={importFileRef} onChange={handleFileImport} accept=".json" className="hidden" />
        </div>
    );
};

export default App;
