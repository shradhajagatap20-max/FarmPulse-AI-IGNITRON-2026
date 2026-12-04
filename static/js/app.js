const API_BASE_URL = "";
const LANG_STORAGE_KEY = "farmpulse_lang";
const FCM_TOKEN_STORAGE_KEY = "farmpulse_fcm_token";
const DEFAULT_UNCONFIGURED_SOURCE = "Not configured - add local soil-test or agricultural extension guidance";

let currentLang = "en";
let latestAnalysis = null;
let latestWeather = null;
let latestWeatherTrends = [];
let latestMoistureTrends = [];
let latestHistoryRecords = null;
let latestWaterData = null;
let latestMarketData = null;
let latestLeafScan = null;
let latestLeafScansList = [];
let latestNotifications = [];
let latestDeliveries = [];
let latestFields = [];
let latestMlInfo = null;
let latestMlPrediction = null;
let currentUser = null;
let analysisDataSource = "manual";
let backendStatusState = "checking"; // "checking" | "connected" | "unavailable"

let rainChart = null;
let waterChart = null;
let moistureTrendChart = null;

let isSpeaking = false;
let speechSessionId = 0;
let selectedScenario = "irrigate_today";
const statusMessageState = {};

const T = {
    en: {
        brandSubtitle: "Smart Agriculture Intelligence",
        sidebarFooter: "Agriculture • Data • Intelligence",
        navDashboard: "Dashboard",
        navAnalysis: "Farm Analysis",
        navWater: "Water & Fields",
        navSoil: "Soil & NPK",
        navMl: "ML Crop Predictor",
        navWeather: "Weather Forecast",
        navMarket: "Mandi Prices",
        navMonitoring: "Leaf Stress AI",
        navRecommendations: "Recommendations",
        navAlerts: "Alerts",
        navHistory: "History",
        navFeedback: "Feedback",

        topbarEyebrow: "FARMPULSE AI PLATFORM",
        topbarTitle: "Smart Agriculture Dashboard",
        topbarSubtitle: "Understand your soil, save water, check mandi prices, and detect crop stress.",
        languageLabel: "Language",
        farmerLoginBtn: "Farmer Login",
        backendChecking: "Checking backend...",
        backendConnected: "Backend connected",
        backendUnavailable: "Backend unavailable",

        overviewEyebrow: "CENTRALIZED OVERVIEW",
        overviewTitle: "Farm Dashboard",
        noAnalysisYet: "No analysis yet",
        updatedPrefix: "Updated",
        lblSelectedCrop: "Selected crop",
        subSelectedCrop: "Current analysis",
        lblSoilMoisture: "Soil moisture",
        subSoilMoisture: "Entered measurement",
        lblSoilPh: "Soil pH",
        awaitingData: "Awaiting data",
        lblRainProb: "Rain probability",
        subRainProb: "Open-Meteo forecast",
        lblWaterSavedDash: "Water saved",
        subWaterSavedDash: "Vs. flood baseline",
        lblCropMonitoring: "Leaf health status",
        readyForScan: "Ready for scan",
        subCropMonitoring: "Upload leaf photo",
        latestInsightEyebrow: "LATEST INSIGHT",
        latestInsightTitle: "Farm recommendation",
        latestRecPlaceholder: "Submit farm details to generate recommendations.",

        analysisEyebrow: "INPUT DATA",
        analysisTitle: "Farm Analysis",
        analysisSubtitle: "Enter measured soil values and coordinates, or simulate an IoT sensor reading.",
        simulateSensorBtn: "📡 Simulate Sensor Reading",
        simulationBannerText: "Simulated sensor values loaded (no physical IoT hardware connected).",
        lblFieldSelect: "Field / Plot",
        lblCrop: "Crop",
        optSelectCrop: "Select crop",
        lblMoisture: "Soil moisture (%)",
        lblPh: "Soil pH",
        lblNitrogen: "Nitrogen (N)",
        lblPhosphorus: "Phosphorus (P)",
        lblPotassium: "Potassium (K)",
        lblLatitude: "Farm latitude",
        lblLongitude: "Farm longitude",
        phMoisture: "e.g. 42",
        phPh: "e.g. 6.5",
        phNitrogen: "e.g. 50",
        phPhosphorus: "e.g. 30",
        phPotassium: "e.g. 40",
        phCoord: "Required for live weather",
        analysisHelp: "Use actual soil-test measurements where possible. Enter both coordinates for local weather.",
        analyzeBtn: "Analyze My Farm",
        analyzingBtn: "Analyzing...",
        checkWeatherBtn: "Check Weather Forecast",
        checkingWeatherBtn: "Checking Weather...",
        analyzingMsg: "Analyzing soil and retrieving weather forecast...",
        analysisSuccess: "Analysis completed and saved successfully.",
        weatherCheckCoordsRequired: "Enter both valid latitude and longitude to check weather.",
        weatherCheckDone: "Weather forecast updated from Open-Meteo.",
        weatherCheckUnavailable: "Live weather could not be retrieved from Open-Meteo.",

        errSelectCrop: "Please select a crop.",
        errMoisture: "Moisture must be between 0 and 100.",
        errPh: "pH must be between 0 and 14.",
        errNutrient: "must be a valid non-negative number.",
        errBothCoords: "Enter both latitude and longitude for weather.",
        errLatitude: "Latitude must be between -90 and 90.",
        errLongitude: "Longitude must be between -180 and 180.",
        errRequestFailed: "The server request failed.",
        errBackendUnreachable: "Cannot reach the Flask backend server. Make sure app.py is running on http://127.0.0.1:5000.",

        waterEyebrow: "INPUT & WATER MANAGEMENT",
        waterTitle: "Smart Irrigation & Water Savings",
        waterSubtitle: "Track water consumption, detect over-irrigation, manage fields, and plan crop-specific irrigation schedules.",
        lblTotalWaterUsed: "Total water applied",
        subTotalWaterUsed: "Logged sessions",
        lblTotalWaterSaved: "Estimated water saved",
        subWaterSavingsPct: "vs. flood baseline",
        lblOverIrrigationCount: "Over-irrigation alerts",
        subOverIrrigation: "Flagged events",
        lblDailyCropNeed: "Recommended daily need",
        waterLogHeading: "Log Irrigation & Check Over-Irrigation",
        lblWaterField: "Field",
        lblWaterMethod: "Irrigation method",
        lblWaterArea: "Area (acres)",
        lblWaterApplied: "Water applied (liters)",
        logWaterBtn: "Log Water Usage",
        calcScheduleBtn: "Calculate Crop Schedule",
        waterScheduleTitle: "Smart Irrigation Schedule",
        waterScheduleDefault: "Select a field or click Calculate Crop Schedule to compute crop-specific water requirements.",
        addFieldHeading: "Add Farm Plot / Field",
        lblNewFieldName: "Field name",
        lblNewFieldCrop: "Crop",
        lblNewFieldArea: "Area (acres)",
        lblNewFieldMethod: "Method",
        addFieldBtn: "Save Field",
        waterChartTitle: "Water Applied vs. Flood Baseline (Liters)",
        waterChartEmpty: "Log an irrigation event to visualize water usage and savings.",
        waterLoggedOk: "Irrigation logged within recommended water budget.",
        waterLoggedOver: "Over-irrigation alert flagged! Review alert details below.",
        fieldSavedOk: "Field saved successfully.",
        waterChartAppliedLabel: "Water applied (L)",
        waterChartBaselineLabel: "Flood baseline (L)",
        waterCols: { field: "Field", crop: "Crop", method: "Method", applied: "Applied", saved: "Saved", status: "Status" },
        waterStatusOk: "Optimal",
        waterStatusOver: "Over-irrigated",

        soilEyebrow: "SOIL INTELLIGENCE",
        soilTitle: "Soil pH, NPK & Fertilizer Guidance",
        soilSubtitle: "Nutrient comparisons use your configured crop guidance and soil pH chemistry.",
        soilPhHeading: "Soil pH condition",
        awaitingAnalysis: "Awaiting analysis",
        soilPhDefaultMsg: "Submit your farm measurements to view soil pH information.",
        soilPhComparisonPrefix: "Crop-specific pH comparison",
        notChecked: "Not checked",
        nutrientDefaultMsg: "Awaiting analysis.",
        lblNitrogenTitle: "Nitrogen",
        lblPhosphorusTitle: "Phosphorus",
        lblPotassiumTitle: "Potassium",
        guidanceSourceLabel: "Guidance source",
        unconfiguredSourceText: "Not configured - add local soil-test or agricultural extension guidance",
        fertilizerHeading: "Fertilizer & Nutrient Management Notes",
        fertilizerDefault: "Submit a farm analysis to view pH-aware nutrient and split-application guidance.",
        moistureTrendTitle: "Soil Moisture & pH Trend (Recent Analyses)",
        moistureTrendEmpty: "Recent analysis moisture readings will plot here.",
        trendMoistureLabel: "Soil moisture (%)",
        trendPhLabel: "Soil pH",

        phConditionMap: { "Acidic": "Acidic", "Near-neutral": "Near-neutral", "Alkaline": "Alkaline" },
        statusMap: { "Low": "Low", "High": "High", "Within range": "Within range", "Not configured": "Not configured" },
        nutrientRangeNotConfigured: "Crop-specific reference range has not been configured.",
        nutrientBelowRange: "Below the configured range",
        nutrientAboveRange: "Above the configured range",
        nutrientWithinRange: "Within the configured range",
        soilMsgTemplate: (cond, val, phStatus, unconfigured) =>
            `Soil pH is ${cond} (${val}). Crop-specific pH comparison: ${phStatus}.` +
            (unconfigured ? " Configure the crop pH range in crop_guidance.json for a crop-specific comparison." : ""),

        mlEyebrow: "MACHINE LEARNING · TRAINED DATASET",
        mlTitle: "ML Crop Suitability Predictor",
        mlSubtitle: "Trained Random Forest classifier on 2,200 soil & climate samples across 22 crops (Crop_recommendation.csv).",
        mlModelBadge: "RandomForest Ready",
        mlInputHeading: "Soil & Climate Inputs (Auto-filled from Analysis)",
        lblMlN: "Nitrogen (N)",
        lblMlP: "Phosphorus (P)",
        lblMlK: "Potassium (K)",
        lblMlPh: "Soil pH",
        lblMlTemp: "Temperature (°C)",
        lblMlHum: "Humidity (%)",
        lblMlRain: "Seasonal Rainfall (mm)",
        mlPredictBtn: "🤖 Predict Suitable Crops",
        mlResultEyebrow: "MODEL OUTPUT (predict_proba)",
        mlTopCropDefault: "Run prediction or Farm Analysis",
        mlPredictedSuccess: "Random Forest suitability prediction updated.",

        weatherEyebrow: "WEATHER INTELLIGENCE",
        weatherTitle: "Weather-aware Farming",
        weatherSubtitle: "Live forecast & FAO Evapotranspiration (ET₀) from Open-Meteo for your farm coordinates.",
        providerNotLoaded: "Not loaded",
        providerLive: "Open-Meteo live",
        providerUnavailable: "Unavailable",
        lblCurrentTemp: "Current temperature",
        lblWeatherRainProb: "Rain probability",
        lblExpectedRainfall: "Expected rainfall today",
        lblMaxTemp: "Maximum temperature",
        lblWeatherEt0: "Evapotranspiration (ET₀)",
        weatherWarningsTitle: "Weather warnings",
        weatherDefaultWarning: "Enter farm coordinates and submit an analysis to load the forecast.",
        weatherChartTitle: "Three-day rainfall forecast",
        weatherChartEmpty: "Three-day forecast data will appear after weather is loaded.",
        chartRainfallLabel: "Forecast rainfall (mm)",
        chartProbLabel: "Rain probability (%)",
        chartRainAxis: "Rainfall (mm)",
        chartProbAxis: "Probability (%)",
        forecastRainLabel: "Rainfall",
        forecastProbLabel: "Rain prob",
        forecastTempLabel: "Temp",
        unavailable: "Unavailable",
        weatherStatusLive: "Live forecast received from Open-Meteo.",
        weatherStatusUnavailable: "Live weather temporarily unavailable.",
        weatherStatusNoCoords: "Enter both coordinates to retrieve a local forecast.",
        weatherWarnCodes: {
            high_rain_prob: "High forecast probability of precipitation. Check field drainage and local conditions.",
            meaningful_rain: "Meaningful rainfall is forecast. Review irrigation plans and avoid unnecessary watering.",
            high_max_temp: "High daytime temperature is forecast. Monitor crop and soil moisture conditions.",
            none: "No threshold-based weather warning was triggered by the available forecast.",
            unavailable: "Weather forecast could not be retrieved. Check internet connectivity and coordinates.",
            no_coordinates: "Weather forecast not requested because coordinates were not supplied."
        },

        marketEyebrow: "MARKET & CENTRAL DATA",
        marketTitle: "Mandi Prices & Market Intelligence",
        marketSubtitle: "Live Agmarknet prices when configured, combined with farmer-logged entries and clearly labelled reference data.",
        lblMarketFilter: "Filter by crop",
        refreshMarketBtn: "🔄 Refresh Mandi Prices",
        logMarketHeading: "Log Local Mandi Price Observation",
        lblMarketCrop: "Crop",
        lblMarketName: "Mandi / Market name",
        lblMarketMin: "Min price (INR/qtl)",
        lblMarketModal: "Modal price (INR/qtl)",
        lblMarketMax: "Max price (INR/qtl)",
        saveMarketBtn: "Save Local Price",
        marketSavedOk: "Local mandi price saved.",
        marketAvgModal: "Average modal price",
        marketBestMarket: "Highest modal market",
        marketRecordCount: "Markets tracked",
        marketCols: { crop: "Crop", market: "Market / Mandi", range: "Min – Max", modal: "Modal Price", date: "Date", source: "Data Source" },
        marketSources: { agmarknet_live: "Agmarknet Live", farmer_entry: "Farmer Entry", sample_reference: "Sample Reference" },

        monitoringEyebrow: "EARLY CROP STRESS DETECTION",
        monitoringTitle: "Leaf Image Stress Analyzer",
        monitoringSubtitle: "Upload a crop leaf photo for real HSV & Excess-Green optical screening (chlorosis, fungal spots, pest damage).",
        leafModelBadge: "CV Optical Screening",
        lblLeafCrop: "Crop",
        lblLeafField: "Field",
        lblLeafFile: "Upload leaf photo (PNG, JPG, WEBP)",
        scanLeafBtn: "🔬 Analyze Leaf Health",
        scanningLeafBtn: "Analyzing Leaf...",
        leafResultEyebrow: "MEASURED PIXEL ANALYSIS",
        leafConditionDefault: "Upload a leaf photo to inspect",
        leafSeverityNotScanned: "Not scanned",
        leafRecHeading: "Action & Prevention Guidance",
        leafDefaultRec: "Optical pixel breakdown and prevention steps will appear after scanning a leaf image.",
        leafLimitationsNote: "Method: Deterministic HSV & Excess Green (ExG) optical pixel analysis (not a trained neural network). Architecture is ready for TFLite/ONNX integration.",
        leafHistoryHeading: "Recent Leaf Stress Scans",
        leafHistoryEmpty: "No leaf scans recorded yet.",
        leafScanComplete: "Leaf optical stress scan completed and saved.",
        leafBarHealthy: "Healthy green foliage",
        leafBarYellow: "Chlorosis / yellowing (N-stress signal)",
        leafBarNecrotic: "Dark / necrotic spots (fungal signal)",
        leafBarPale: "Pale / stippled / edge damage",

        recEyebrow: "DECISION SUPPORT",
        recTitle: "Farm Recommendations",
        recRuleNote: "Transparent rule-based screening using entered soil values, configured crop guidance, and live weather.",
        recPlaceholder: "Recommendations will appear after farm analysis.",
        recCardTitles: {
            irrigation: "💧 Irrigation guidance",
            soil: "🌱 Soil condition",
            nutrients: "🧪 NPK nutrient status",
            weather_warning: "🌦️ Weather warning",
            water_schedule: "🚿 Water schedule"
        },
        recReasonLabel: "Reason",
        recMoistureLowMsg: "Entered soil moisture is low. Check root-zone moisture before deciding whether irrigation is needed.",
        recMoistureLowReason: "Rule-based screening: the entered moisture value is below 30%.",
        recMoistureHighMsg: "Entered soil moisture is high. Check drainage and avoid unnecessary irrigation.",
        recMoistureHighReason: "Rule-based screening: the entered moisture value is above 75%.",
        recMoistureOkMsg: "Entered soil moisture is within the prototype screening band. Continue monitoring.",
        recMoistureOkReason: "Rule-based screening: the entered value is between 30% and 75%.",
        recSoilReason: "pH is classified descriptively and compared with crop guidance only when configured.",
        recNutrientReason: "Rule-based comparison against configured crop guidance and soil pH chemistry. No unverified kg/ha doses are invented.",
        recWeatherLiveReason: "Rule-based check on the current Open-Meteo forecast for the supplied coordinates.",
        recWeatherUnavailableMsg: "Live weather is unavailable. Do not use this analysis as a weather forecast.",
        recScheduleReason: "Calculated using FAO-56 crop coefficient (Kc), irrigation efficiency, and Open-Meteo ET0/rainfall.",

        scenarioEyebrow: "FARMER DECISION EXPLORER",
        scenarioTitle: "Irrigation Decision Scenario Calculator",
        scenarioSubtitle: "Compare possible field decisions using your entered soil moisture and Open-Meteo weather forecast.",
        thScenarioDecision: "Decision",
        thScenarioConsideration: "Expected consideration",
        thScenarioContext: "Current field & weather context",
        scenarioOptions: {
            irrigate_today: { title: "Irrigate today", consideration: "Soil moisture may improve" },
            wait_for_rain: { title: "Wait for rain", consideration: "May avoid unnecessary watering if rain arrives" },
            check_tomorrow: { title: "Check tomorrow", consideration: "Useful when current conditions are uncertain" }
        },
        scenarioCtxIrrigateLow: (m) => `Entered moisture is ${m}% (below 30% screening threshold). Irrigation can help restore root-zone moisture if no rain is imminent.`,
        scenarioCtxIrrigateHigh: (m) => `Entered moisture is ${m}% (above 75% screening threshold). Adding water today risks excess moisture; check drainage first.`,
        scenarioCtxIrrigateOk: (m) => `Entered moisture is ${m}% (within 30%–75% band). Only light or targeted watering would be needed unless field checks show dryness.`,
        scenarioCtxIrrigateNoSoil: "Enter soil moisture or run an analysis to evaluate how today's irrigation fits your soil state.",
        scenarioCtxWaitHighRain: (prob, mm) => `Open-Meteo shows ${prob ?? "--"}% rain probability and ${mm ?? "--"} mm expected rainfall — waiting could save water.`,
        scenarioCtxWaitLowRain: (prob, mm) => `Open-Meteo shows ${prob ?? "--"}% rain probability and ${mm ?? "--"} mm expected rainfall — rain may not arrive soon.`,
        scenarioCtxWaitNoWeather: "Live Open-Meteo forecast is not loaded yet. Enter farm coordinates to check rain probability before waiting.",
        scenarioCtxCheckWeather: (maxT, prob) => `Useful while monitoring ${maxT !== null && maxT !== undefined ? `${maxT}°C max temp` : "field moisture"} and ${prob !== null && prob !== undefined ? `${prob}% rain chance` : "local weather changes"} tomorrow.`,
        scenarioCtxCheckNoData: "Enter soil measurements and farm coordinates to compare tomorrow's soil and forecast conditions.",

        voiceTitle: "Voice Assistant",
        voiceSubtitle: "Listen to your latest farm recommendations and leaf stress findings.",
        voiceNeedAnalysis: "Complete an analysis or leaf scan to enable the voice assistant.",
        voiceReady: "Audio summary ready. Press Listen to play.",
        listenBtn: "🔊 Listen",
        listenFallbackBtn: "🔊 Listen in English (Fallback)",
        stopVoiceBtn: "⏹ Stop",
        voiceUnsupported: "This browser does not support speech synthesis. Try an updated version of Chrome or Edge.",
        voiceNoNativeVoice: (langName) =>
            `${langName} speech voice is not available in this browser/device. We will not read ${langName} text with an English voice. You can use the English audio fallback button below.`,
        voiceNoEnglishVoice: "No English speech voice is available on this device or browser.",
        voiceSpeaking: (langName) => `Reading recommendations in ${langName}...`,
        voiceDone: "Audio playback finished.",
        voiceStopped: "Audio playback stopped.",
        voiceError: "Speech playback failed. Please check your browser voice settings.",
        langDisplayName: "English",

        heroPhotoTitle: "Monitor Soil, Save Water & Protect Crop Health",
        heroPhotoSubtitle: "Track drip irrigation efficiency, check crop-specific NPK thresholds, explore mandi prices, and screen crop leaves in English, Kannada, or Hindi.",
        lblCropVisualPick: "Select crop visually:",
        lblLeafSamples: "Or click a real reference leaf photo to test optical screening:",
        leafSampleHealthy: "Healthy Leaf",
        leafSampleChlorosis: "Chlorosis (Low N)",
        leafSampleBlight: "Fungal Leaf Spot",

        alertsEyebrow: "ALERTS & WARNINGS",
        alertsTitle: "Farmer Alerts & Warnings",
        alertsSubtitle: "Real-time agricultural alerts (over-irrigation, soil moisture, fertilizer, disease, pest, and weather) shown directly on the website.",
        testAlertBtn: "🚨 Test Over-Irrigation Alert",
        markAllReadBtn: "✓ Mark All Read",
        alertsEmpty: "No alerts triggered yet. Over-irrigation, soil moisture, fertilizer, leaf stress, and weather alerts appear here.",
        alertFeedHeading: "Agricultural Alerts",
        lblAlertTypeFilter: "Filter by alert type",
        btnViewDetails: "View Details",
        btnMarkRead: "Mark as Read",
        btnResolve: "Resolve Alert",

        historyEyebrow: "SAVED RECORDS",
        historyTitle: "Analysis History",
        historyBtn: "Load History",
        historyLoading: "Loading saved analysis history...",
        historyEmpty: "No analysis records found yet.",
        historyCols: { timestamp: "Timestamp", crop: "Crop", moisture: "Moisture", ph: "pH", npk: "N / P / K", status: "Source" },

        feedbackEyebrow: "FARMER EXPERIENCE",
        feedbackTitle: "Farmer Feedback",
        lblHelpful: "Were the recommendations helpful?",
        lblCompleted: "Did you complete the suggested action?",
        optYes: "Yes",
        optNo: "No",
        lblComments: "Comments",
        phComments: "Share your feedback",
        submitFeedbackBtn: "Submit Feedback",
        feedbackSuccess: "Thank you! Your feedback has been saved.",
        footerText: "FarmPulse AI · Smart Agriculture Management System"
    },

    kn: {
        brandSubtitle: "ಸ್ಮಾರ್ಟ್ ಕೃಷಿ ಬುದ್ಧಿಮತ್ತೆ",
        sidebarFooter: "ಕೃಷಿ • ದತ್ತಾಂಶ • ಬುದ್ಧಿಮತ್ತೆ",
        navDashboard: "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
        navAnalysis: "ಕೃಷಿ ವಿಶ್ಲೇಷಣೆ",
        navWater: "ನೀರು ಮತ್ತು ಹೊಲಗಳು",
        navSoil: "ಮಣ್ಣು ಮತ್ತು NPK",
        navMl: "ML ಬೆಳೆ ಮುನ್ಸೂಚಕ",
        navWeather: "ಹವಾಮಾನ ಮುನ್ಸೂಚನೆ",
        navMarket: "ಮಂಡಿ ಬೆಲೆಗಳು",
        navMonitoring: "ಎಲೆ ಒತ್ತಡ AI",
        navRecommendations: "ಶಿಫಾರಸುಗಳು",
        navAlerts: "ಎಚ್ಚರಿಕೆಗಳು",
        navHistory: "ಇತಿಹಾಸ",
        navFeedback: "ಪ್ರತಿಕ್ರಿಯೆ",

        topbarEyebrow: "FARMPULSE AI ವೇದಿಕೆ",
        topbarTitle: "ಸ್ಮಾರ್ಟ್ ಕೃಷಿ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
        topbarSubtitle: "ಮಣ್ಣನ್ನು ಅರ್ಥಮಾಡಿಕೊಳ್ಳಿ, ನೀರು ಉಳಿಸಿ, ಮಂಡಿ ಬೆಲೆ ನೋಡಿ ಮತ್ತು ಬೆಳೆ ಒತ್ತಡವನ್ನು ಗುರುತಿಸಿ.",
        languageLabel: "ಭಾಷೆ",
        farmerLoginBtn: "ರೈತ ಲಾಗಿನ್",
        backendChecking: "ಬ್ಯಾಕೆಂಡ್ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...",
        backendConnected: "ಬ್ಯಾಕೆಂಡ್ ಸಂಪರ್ಕಗೊಂಡಿದೆ",
        backendUnavailable: "ಬ್ಯಾಕೆಂಡ್ ಲಭ್ಯವಿಲ್ಲ",

        overviewEyebrow: "ಕೇಂದ್ರೀಕೃತ ಅವಲೋಕನ",
        overviewTitle: "ಕೃಷಿ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
        noAnalysisYet: "ಇನ್ನೂ ವಿಶ್ಲೇಷಣೆ ಇಲ್ಲ",
        updatedPrefix: "ನವೀಕರಿಸಲಾಗಿದೆ",
        lblSelectedCrop: "ಆಯ್ಕೆಮಾಡಿದ ಬೆಳೆ",
        subSelectedCrop: "ಪ್ರಸ್ತುತ ವಿಶ್ಲೇಷಣೆ",
        lblSoilMoisture: "ಮಣ್ಣಿನ ತೇವಾಂಶ",
        subSoilMoisture: "ನಮೂದಿಸಿದ ಮಾಪನ",
        lblSoilPh: "ಮಣ್ಣಿನ pH",
        awaitingData: "ದತ್ತಾಂಶಕ್ಕಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ",
        lblRainProb: "ಮಳೆ ಸಾಧ್ಯತೆ",
        subRainProb: "Open-Meteo ಮುನ್ಸೂಚನೆ",
        lblWaterSavedDash: "ಉಳಿಸಿದ ನೀರು",
        subWaterSavingsPct: "ಸಾಂಪ್ರದಾಯಿಕ ನೀರಾವರಿಗೆ ಹೋಲಿಸಿದರೆ",
        subWaterSavedDash: "ಸಾಂಪ್ರದಾಯಿಕ ನೀರಾವರಿಗೆ ಹೋಲಿಸಿದರೆ",
        lblCropMonitoring: "ಎಲೆ ಆರೋಗ್ಯ ಸ್ಥಿತಿ",
        readyForScan: "ಸ್ಕ್ಯಾನ್‌ಗೆ ಸಿದ್ಧ",
        subCropMonitoring: "ಎಲೆ ಚಿತ್ರ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ",
        latestInsightEyebrow: "ಇತ್ತೀಚಿನ ಮಾಹಿತಿ",
        latestInsightTitle: "ಕೃಷಿ ಶಿಫಾರಸು",
        latestRecPlaceholder: "ಶಿಫಾರಸುಗಳನ್ನು ಪಡೆಯಲು ಜಮೀನಿನ ವಿವರಗಳನ್ನು ಸಲ್ಲಿಸಿ.",

        analysisEyebrow: "ಇನ್‌ಪುಟ್ ದತ್ತಾಂಶ",
        analysisTitle: "ಕೃಷಿ ವಿಶ್ಲೇಷಣೆ",
        analysisSubtitle: "ಮಣ್ಣಿನ ಮೌಲ್ಯಗಳು ಮತ್ತು ನಿರ್ದೇಶಾಂಕಗಳನ್ನು ನಮೂದಿಸಿ, ಅಥವಾ IoT ಸೆನ್ಸರ್ ಅನ್ನು ಸಿಮ್ಯುಲೇಟ್ ಮಾಡಿ.",
        simulateSensorBtn: "📡 ಸೆನ್ಸರ್ ಸಿಮ್ಯುಲೇಟ್ ಮಾಡಿ",
        simulationBannerText: "ಸಿಮ್ಯುಲೇಟೆಡ್ ಸೆನ್ಸರ್ ಮೌಲ್ಯಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗಿದೆ (ಭೌತಿಕ IoT ಸೆನ್ಸರ್ ಸಂಪರ್ಕಗೊಂಡಿಲ್ಲ).",
        lblFieldSelect: "ಹೊಲ / ಪ್ಲಾಟ್",
        lblCrop: "ಬೆಳೆ",
        optSelectCrop: "ಬೆಳೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ",
        lblMoisture: "ಮಣ್ಣಿನ ತೇವಾಂಶ (%)",
        lblPh: "ಮಣ್ಣಿನ pH",
        lblNitrogen: "Nitrogen (N)",
        lblPhosphorus: "Phosphorus (P)",
        lblPotassium: "Potassium (K)",
        lblLatitude: "ಜಮೀನಿನ ಅಕ್ಷಾಂಶ (Latitude)",
        lblLongitude: "ಜಮೀನಿನ ರೇಖಾಂಶ (Longitude)",
        phMoisture: "ಉದಾ. 42",
        phPh: "ಉದಾ. 6.5",
        phNitrogen: "ಉದಾ. 50",
        phPhosphorus: "ಉದಾ. 30",
        phPotassium: "ಉದಾ. 40",
        phCoord: "ಲೈವ್ ಹವಾಮಾನಕ್ಕೆ ಅಗತ್ಯ",
        analysisHelp: "ಸಾಧ್ಯವಾದಷ್ಟು ನಿಜವಾದ ಮಣ್ಣು ಪರೀಕ್ಷೆಯ ಮೌಲ್ಯಗಳನ್ನು ಬಳಸಿ. ಸ್ಥಳೀಯ ಹವಾಮಾನಕ್ಕೆ ಎರಡೂ ನಿರ್ದೇಶಾಂಕಗಳನ್ನು ನಮೂದಿಸಿ.",
        analyzeBtn: "ನನ್ನ ಜಮೀನು ವಿಶ್ಲೇಷಿಸಿ",
        analyzingBtn: "ವಿಶ್ಲೇಷಿಸಲಾಗುತ್ತಿದೆ...",
        checkWeatherBtn: "ಹವಾಮಾನ ಮಾತ್ರ ಪರಿಶೀಲಿಸಿ",
        checkingWeatherBtn: "ಹವಾಮಾನ ಪಡೆಯಲಾಗುತ್ತಿದೆ...",
        analyzingMsg: "ಮಣ್ಣನ್ನು ವಿಶ್ಲೇಷಿಸಿ ಹವಾಮಾನ ಮುನ್ಸೂಚನೆಯನ್ನು ಪಡೆಯಲಾಗುತ್ತಿದೆ...",
        analysisSuccess: "ವಿಶ್ಲೇಷಣೆ ಪೂರ್ಣಗೊಂಡು ಸುರಕ್ಷಿತವಾಗಿ ಉಳಿಸಲಾಗಿದೆ.",
        weatherCheckCoordsRequired: "ಹವಾಮಾನ ಪರಿಶೀಲಿಸಲು ಮಾನ್ಯವಾದ ಅಕ್ಷಾಂಶ ಮತ್ತು ರೇಖಾಂಶ ಎರಡನ್ನೂ ನಮೂದಿಸಿ.",
        weatherCheckDone: "Open-Meteo ನಿಂದ ಹವಾಮಾನ ಮುನ್ಸೂಚನೆ ನವೀಕರಿಸಲಾಗಿದೆ.",
        weatherCheckUnavailable: "Open-Meteo ನಿಂದ ಲೈವ್ ಹವಾಮಾನ ಪಡೆಯಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",

        errSelectCrop: "ದಯವಿಟ್ಟು ಒಂದು ಬೆಳೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.",
        errMoisture: "ತೇವಾಂಶವು 0 ಮತ್ತು 100 ರ ನಡುವೆ ಇರಬೇಕು.",
        errPh: "pH ಮೌಲ್ಯವು 0 ಮತ್ತು 14 ರ ನಡುವೆ ಇರಬೇಕು.",
        errNutrient: "ಮಾನ್ಯವಾದ ಧನಾತ್ಮಕ ಸಂಖ್ಯೆಯಾಗಿರಬೇಕು.",
        errBothCoords: "ಹವಾಮಾನಕ್ಕಾಗಿ ಅಕ್ಷಾಂಶ ಮತ್ತು ರೇಖಾಂಶ ಎರಡನ್ನೂ ನಮೂದಿಸಿ.",
        errLatitude: "ಅಕ್ಷಾಂಶವು -90 ಮತ್ತು 90 ರ ನಡುವೆ ಇರಬೇಕು.",
        errLongitude: "ರೇಖಾಂಶವು -180 ಮತ್ತು 180 ರ ನಡುವೆ ಇರಬೇಕು.",
        errRequestFailed: "ಸರ್ವರ್ ವಿನಂತಿ ವಿಫಲವಾಗಿದೆ.",
        errBackendUnreachable: "Flask ಬ್ಯಾಕೆಂಡ್ ಸರ್ವರ್ ಅನ್ನು ತಲುಪಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. app.py http://127.0.0.1:5000 ನಲ್ಲಿ ಚಾಲನೆಯಲ್ಲಿದೆಯೇ ಎಂದು ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.",

        waterEyebrow: "ನೀರು ಮತ್ತು ಒಳಹರಿವು ನಿರ್ವಹಣೆ",
        waterTitle: "ಸ್ಮಾರ್ಟ್ ನೀರಾವರಿ ಮತ್ತು ನೀರು ಉಳಿತಾಯ",
        waterSubtitle: "ನೀರಿನ ಬಳಕೆಯನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಿ, ಹೆಚ್ಚುವರಿ ನೀರಾವರಿಯನ್ನು ಪತ್ತೆಹಚ್ಚಿ ಮತ್ತು ಬೆಳೆ-ನಿರ್ದಿಷ್ಟ ವೇಳಾಪಟ್ಟಿಯನ್ನು ಯೋಜಿಸಿ.",
        lblTotalWaterUsed: "ಒಟ್ಟು ಬಳಸಿದ ನೀರು",
        subTotalWaterUsed: "ದಾಖಲಾದ ಅವಧಿಗಳು",
        lblTotalWaterSaved: "ಅಂದಾಜು ಉಳಿಸಿದ ನೀರು",
        lblOverIrrigationCount: "ಹೆಚ್ಚುವರಿ ನೀರಾವರಿ ಎಚ್ಚರಿಕೆಗಳು",
        subOverIrrigation: "ಗುರುತಿಸಿದ ಘಟನೆಗಳು",
        lblDailyCropNeed: "ಶಿಫಾರಸು ಮಾಡಿದ ದೈನಂದಿನ ಅಗತ್ಯ",
        waterLogHeading: "ನೀರಾವರಿ ದಾಖಲಿಸಿ ಮತ್ತು ಹೆಚ್ಚುವರಿ ನೀರು ಪರಿಶೀಲಿಸಿ",
        lblWaterField: "ಹೊಲ",
        lblWaterMethod: "ನೀರಾವರಿ ವಿಧಾನ",
        lblWaterArea: "ವಿಸ್ತೀರ್ಣ (ಎಕರೆ)",
        lblWaterApplied: "ಹಾಕಿದ ನೀರು (ಲೀಟರ್)",
        logWaterBtn: "ನೀರಿನ ಬಳಕೆ ದಾಖಲಿಸಿ",
        calcScheduleBtn: "ಬೆಳೆ ವೇಳಾಪಟ್ಟಿ ಲೆಕ್ಕಾಚಾರ",
        waterScheduleTitle: "ಸ್ಮಾರ್ಟ್ ನೀರಾವರಿ ವೇಳಾಪಟ್ಟಿ",
        waterScheduleDefault: "ಬೆಳೆ-ನಿರ್ದಿಷ್ಟ ನೀರಿನ ಅಗತ್ಯವನ್ನು ಲೆಕ್ಕಾಚಾರ ಮಾಡಲು ಹೊಲವನ್ನು ಆಯ್ಕೆಮಾಡಿ.",
        addFieldHeading: "ಹೊಸ ಹೊಲ / ಪ್ಲಾಟ್ ಸೇರಿಸಿ",
        lblNewFieldName: "ಹೊಲದ ಹೆಸರು",
        lblNewFieldCrop: "ಬೆಳೆ",
        lblNewFieldArea: "ವಿಸ್ತೀರ್ಣ (ಎಕರೆ)",
        lblNewFieldMethod: "ವಿಧಾನ",
        addFieldBtn: "ಹೊಲ ಉಳಿಸಿ",
        waterChartTitle: "ಬಳಸಿದ ನೀರು vs ಸಾಂಪ್ರದಾಯಿಕ ನೀರಾವರಿ (ಲೀಟರ್)",
        waterChartEmpty: "ನೀರಿನ ಬಳಕೆ ಮತ್ತು ಉಳಿತಾಯವನ್ನು ನೋಡಲು ನೀರಾವರಿ ದಾಖಲಿಸಿ.",
        waterLoggedOk: "ನೀರಾವರಿ ಶಿಫಾರಸು ಮಾಡಿದ ನೀರಿನ ಮಿತಿಯಲ್ಲಿದೆ.",
        waterLoggedOver: "ಹೆಚ್ಚುವರಿ ನೀರಾವರಿ ಎಚ್ಚರಿಕೆ ಗುರುತಿಸಲಾಗಿದೆ!",
        fieldSavedOk: "ಹೊಲವನ್ನು ಯಶಸ್ವಿಯಾಗಿ ಉಳಿಸಲಾಗಿದೆ.",
        waterChartAppliedLabel: "ಬಳಸಿದ ನೀರು (L)",
        waterChartBaselineLabel: "ಫ್ಲಡ್ ಬೇಸ್‌ಲೈನ್ (L)",
        waterCols: { field: "ಹೊಲ", crop: "ಬೆಳೆ", method: "ವಿಧಾನ", applied: "ಬಳಸಿದ್ದು", saved: "ಉಳಿತಾಯ", status: "ಸ್ಥಿತಿ" },
        waterStatusOk: "ಸೂಕ್ತವಾಗಿದೆ",
        waterStatusOver: "ಹೆಚ್ಚುವರಿ ನೀರಾವರಿ",

        soilEyebrow: "ಮಣ್ಣಿನ ಬುದ್ಧಿಮತ್ತೆ",
        soilTitle: "ಮಣ್ಣಿನ pH, NPK ಮತ್ತು ಗೊಬ್ಬರ ಮಾರ್ಗದರ್ಶನ",
        soilSubtitle: "ಪೋಷಕಾಂಶಗಳ ಹೋಲಿಕೆಗಳು ನಿಮ್ಮ ಬೆಳೆ ಮಾರ್ಗಸೂಚಿ ಮತ್ತು ಮಣ್ಣಿನ pH ರಸಾಯನಶಾಸ್ತ್ರವನ್ನು ಬಳಸುತ್ತವೆ.",
        soilPhHeading: "ಮಣ್ಣಿನ pH ಸ್ಥಿತಿ",
        awaitingAnalysis: "ವಿಶ್ಲೇಷಣೆಗಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ",
        soilPhDefaultMsg: "ಮಣ್ಣಿನ pH ಮಾಹಿತಿಯನ್ನು ನೋಡಲು ನಿಮ್ಮ ಜಮೀನಿನ ಮಾಪನಗಳನ್ನು ಸಲ್ಲಿಸಿ.",
        soilPhComparisonPrefix: "ಬೆಳೆ-ನಿರ್ದಿಷ್ಟ pH ಹೋಲಿಕೆ",
        notChecked: "ಪರಿಶೀಲಿಸಲಾಗಿಲ್ಲ",
        nutrientDefaultMsg: "ವಿಶ್ಲೇಷಣೆಗಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ.",
        lblNitrogenTitle: "ಸಾರಜನಕ (Nitrogen)",
        lblPhosphorusTitle: "ರಂಜಕ (Phosphorus)",
        lblPotassiumTitle: "ಪೊಟ್ಯಾಸಿಯಂ (Potassium)",
        guidanceSourceLabel: "ಮಾರ್ಗಸೂಚಿ ಮೂಲ",
        unconfiguredSourceText: "ಹೊಂದಿಸಲಾಗಿಲ್ಲ - ಸ್ಥಳೀಯ ಮಣ್ಣು ಪರೀಕ್ಷೆ ಅಥವಾ ಕೃಷಿ ವಿಸ್ತರಣಾ ಮಾರ್ಗಸೂಚಿಯನ್ನು ಸೇರಿಸಿ",
        fertilizerHeading: "ಗೊಬ್ಬರ ಮತ್ತು ಪೋಷಕಾಂಶ ನಿರ್ವಹಣಾ ಟಿಪ್ಪಣಿಗಳು",
        fertilizerDefault: "pH-ಆಧಾರಿತ ಪೋಷಕಾಂಶ ಮಾರ್ಗದರ್ಶನ ನೋಡಲು ಕೃಷಿ ವಿಶ್ಲೇಷಣೆ ಸಲ್ಲಿಸಿ.",
        moistureTrendTitle: "ಮಣ್ಣಿನ ತೇವಾಂಶ ಮತ್ತು pH ಪ್ರವೃತ್ತಿ",
        moistureTrendEmpty: "ಇತ್ತೀಚಿನ ವಿಶ್ಲೇಷಣೆಯ ತೇವಾಂಶ ಮೌಲ್ಯಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ.",
        trendMoistureLabel: "ಮಣ್ಣಿನ ತೇವಾಂಶ (%)",
        trendPhLabel: "ಮಣ್ಣಿನ pH",

        phConditionMap: { "Acidic": "ಆಮ್ಲೀಯ (Acidic)", "Near-neutral": "ಸಮೀಪ ತಟಸ್ಥ (Near-neutral)", "Alkaline": "ಕ್ಷಾರೀಯ (Alkaline)" },
        statusMap: { "Low": "ಕಡಿಮೆ", "High": "ಹೆಚ್ಚು", "Within range": "ಮಿತಿಯೊಳಗೆ", "Not configured": "ಹೊಂದಿಸಲಾಗಿಲ್ಲ" },
        nutrientRangeNotConfigured: "ಬೆಳೆ-ನಿರ್ದಿಷ್ಟ ಉಲ್ಲೇಖ ಮಿತಿಯನ್ನು ಇನ್ನೂ ಹೊಂದಿಸಲಾಗಿಲ್ಲ.",
        nutrientBelowRange: "ಹೊಂದಿಸಲಾದ ಮಿತಿಗಿಂತ ಕಡಿಮೆ ಇದೆ",
        nutrientAboveRange: "ಹೊಂದಿಸಲಾದ ಮಿತಿಗಿಂತ ಹೆಚ್ಚು ಇದೆ",
        nutrientWithinRange: "ಹೊಂದಿಸಲಾದ ಮಿತಿಯೊಳಗೆ ಇದೆ",
        soilMsgTemplate: (cond, val, phStatus, unconfigured) =>
            `ಮಣ್ಣಿನ pH ${cond} (${val}) ಆಗಿದೆ. ಬೆಳೆ-ನಿರ್ದಿಷ್ಟ pH ಹೋಲಿಕೆ: ${phStatus}.` +
            (unconfigured ? " ಬೆಳೆ-ನಿರ್ದಿಷ್ಟ ಹೋಲಿಕೆಗಾಗಿ crop_guidance.json ನಲ್ಲಿ ಬೆಳೆ pH ಮಿತಿಯನ್ನು ಹೊಂದಿಸಿ." : ""),

        mlEyebrow: "ಯಂತ್ರ ಕಲಿಕೆ · ತರಬೇತಿ ಪಡೆದ ದತ್ತಾಂಶ",
        mlTitle: "ML ಬೆಳೆ ಸೂಕ್ತತೆ ಮುನ್ಸೂಚಕ",
        mlSubtitle: "22 ಬೆಳೆಗಳ 2,200 ಮಣ್ಣು ಮತ್ತು ಹವಾಮಾನ ಮಾದರಿಗಳ ಮೇಲೆ ತರಬೇತಿ ಪಡೆದ Random Forest ಮಾದರಿ (Crop_recommendation.csv).",
        mlModelBadge: "RandomForest ಸಿದ್ಧ",
        mlInputHeading: "ಮಣ್ಣು ಮತ್ತು ಹವಾಮಾನ ಮೌಲ್ಯಗಳು",
        lblMlN: "ಸಾರಜನಕ (N)",
        lblMlP: "ರಂಜಕ (P)",
        lblMlK: "ಪೊಟ್ಯಾಸಿಯಂ (K)",
        lblMlPh: "ಮಣ್ಣಿನ pH",
        lblMlTemp: "ತಾಪಮಾನ (°C)",
        lblMlHum: "ಆರ್ದ್ರತೆ (%)",
        lblMlRain: "ಋತುಮಾನ ಮಳೆ (mm)",
        mlPredictBtn: "🤖 ಸೂಕ್ತ ಬೆಳೆಗಳನ್ನು ಊಹಿಸಿ",
        mlResultEyebrow: "ಮಾದರಿ ಫಲಿತಾಂಶ (predict_proba)",
        mlTopCropDefault: "ಮುನ್ಸೂಚನೆ ಅಥವಾ ಕೃಷಿ ವಿಶ್ಲೇಷಣೆ ನಡೆಸಿ",
        mlPredictedSuccess: "Random Forest ಬೆಳೆ ಸೂಕ್ತತೆ ಮುನ್ಸೂಚನೆ ನವೀಕರಿಸಲಾಗಿದೆ.",

        weatherEyebrow: "ಹವಾಮಾನ ಬುದ್ಧಿಮತ್ತೆ",
        weatherTitle: "ಹವಾಮಾನ ಆಧಾರಿತ ಕೃಷಿ",
        weatherSubtitle: "ನಿಮ್ಮ ಜಮೀನಿನ ನಿರ್ದೇಶಾಂಕಗಳಿಗೆ Open-Meteo ನಿಂದ ಮುನ್ಸೂಚನೆ ಮತ್ತು ET₀ ಪಡೆಯಲಾಗುತ್ತದೆ.",
        providerNotLoaded: "ಲೋಡ್ ಆಗಿಲ್ಲ",
        providerLive: "Open-Meteo ಲೈವ್",
        providerUnavailable: "ಲಭ್ಯವಿಲ್ಲ",
        lblCurrentTemp: "ಪ್ರಸ್ತುತ ತಾಪಮಾನ",
        lblWeatherRainProb: "ಮಳೆ ಸಾಧ್ಯತೆ",
        lblExpectedRainfall: "ಇಂದಿನ ನಿರೀಕ್ಷಿತ ಮಳೆ",
        lblMaxTemp: "ಗರಿಷ್ಠ ತಾಪಮಾನ",
        lblWeatherEt0: "ಬಾಷ್ಪೀಕರಣ (ET₀)",
        weatherWarningsTitle: "ಹವಾಮಾನ ಎಚ್ಚರಿಕೆಗಳು",
        weatherDefaultWarning: "ಮುನ್ಸೂಚನೆ ಲೋಡ್ ಮಾಡಲು ನಿರ್ದೇಶಾಂಕಗಳನ್ನು ನಮೂದಿಸಿ ಮತ್ತು ವಿಶ್ಲೇಷಣೆಯನ್ನು ಸಲ್ಲಿಸಿ.",
        weatherChartTitle: "ಮೂರು ದಿನಗಳ ಮಳೆ ಮುನ್ಸೂಚನೆ",
        weatherChartEmpty: "ಹವಾಮಾನ ಲೋಡ್ ಆದ ನಂತರ ಮೂರು ದಿನಗಳ ಮುನ್ಸೂಚನೆ ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತದೆ.",
        chartRainfallLabel: "ನಿರೀಕ್ಷಿತ ಮಳೆ (mm)",
        chartProbLabel: "ಮಳೆ ಸಾಧ್ಯತೆ (%)",
        chartRainAxis: "ಮಳೆ (mm)",
        chartProbAxis: "ಸಾಧ್ಯತೆ (%)",
        forecastRainLabel: "ಮಳೆ",
        forecastProbLabel: "ಸಾಧ್ಯತೆ",
        forecastTempLabel: "ತಾಪಮಾನ",
        unavailable: "ಲಭ್ಯವಿಲ್ಲ",
        weatherStatusLive: "Open-Meteo ನಿಂದ ಲೈವ್ ಮುನ್ಸೂಚನೆ ಸ್ವೀಕರಿಸಲಾಗಿದೆ.",
        weatherStatusUnavailable: "ಲೈವ್ ಹವಾಮಾನ ತಾತ್ಕಾಲಿಕವಾಗಿ ಲಭ್ಯವಿಲ್ಲ.",
        weatherStatusNoCoords: "ಸ್ಥಳೀಯ ಮುನ್ಸೂಚನೆ ಪಡೆಯಲು ಎರಡೂ ನಿರ್ದೇಶಾಂಕಗಳನ್ನು ನಮೂದಿಸಿ.",
        weatherWarnCodes: {
            high_rain_prob: "ಮಳೆಯ ಹೆಚ್ಚಿನ ಮುನ್ಸೂಚನೆ ಸಾಧ್ಯತೆ ಇದೆ. ಹೊಲದ ನೀರು ಹರಿದುಹೋಗುವ ವ್ಯವಸ್ಥೆಯನ್ನು ಪರಿಶೀಲಿಸಿ.",
            meaningful_rain: "ಗಮನಾರ್ಹ ಮಳೆಯ ಮುನ್ಸೂಚನೆ ಇದೆ. ಅನಗತ್ಯ ನೀರು ಹಾಯಿಸುವುದನ್ನು ತಪ್ಪಿಸಿ.",
            high_max_temp: "ಹಗಲಿನಲ್ಲಿ ಹೆಚ್ಚಿನ ತಾಪಮಾನದ ಮುನ್ಸೂಚನೆ ಇದೆ. ಬೆಳೆ ಮತ್ತು ಮಣ್ಣಿನ ತೇವಾಂಶವನ್ನು ಗಮನಿಸಿ.",
            none: "ಲಭ್ಯವಿರುವ ಮುನ್ಸೂಚನೆಯಿಂದ ಯಾವುದೇ ಹವಾಮಾನ ಎಚ್ಚರಿಕೆ ಉಂಟಾಗಿಲ್ಲ.",
            unavailable: "ಹವಾಮಾನ ಮುನ್ಸೂಚನೆಯನ್ನು ಪಡೆಯಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",
            no_coordinates: "ನಿರ್ದೇಶಾಂಕಗಳನ್ನು ನೀಡದ ಕಾರಣ ಹವಾಮಾನ ಮುನ್ಸೂಚನೆ ವಿನಂತಿಸಲಾಗಿಲ್ಲ."
        },

        marketEyebrow: "ಮಾರುಕಟ್ಟೆ ಮತ್ತು ಕೇಂದ್ರೀಕೃತ ದತ್ತಾಂಶ",
        marketTitle: "ಮಂಡಿ ಬೆಲೆಗಳು ಮತ್ತು ಮಾರುಕಟ್ಟೆ ಮಾಹಿತಿ",
        marketSubtitle: "ಲೈವ್ Agmarknet ಬೆಲೆಗಳು (ಲಭ್ಯವಿದ್ದಾಗ), ರೈತರು ದಾಖಲಿಸಿದ ಬೆಲೆಗಳು ಮತ್ತು ಉಲ್ಲೇಖ ದತ್ತಾಂಶ.",
        lblMarketFilter: "ಬೆಳೆ ಪ್ರಕಾರ ಫಿಲ್ಟರ್ ಮಾಡಿ",
        refreshMarketBtn: "🔄 ಮಂಡಿ ಬೆಲೆ ನವೀಕರಿಸಿ",
        logMarketHeading: "ಸ್ಥಳೀಯ ಮಂಡಿ ಬೆಲೆ ದಾಖಲಿಸಿ",
        lblMarketCrop: "ಬೆಳೆ",
        lblMarketName: "ಮಂಡಿ / ಮಾರುಕಟ್ಟೆ ಹೆಸರು",
        lblMarketMin: "ಕನಿಷ್ಠ ಬೆಲೆ (INR/qtl)",
        lblMarketModal: "ಸಾಮಾನ್ಯ ಬೆಲೆ (INR/qtl)",
        lblMarketMax: "ಗರಿಷ್ಠ ಬೆಲೆ (INR/qtl)",
        saveMarketBtn: "ಬೆಲೆ ಉಳಿಸಿ",
        marketSavedOk: "ಸ್ಥಳೀಯ ಮಂಡಿ ಬೆಲೆ ಉಳಿಸಲಾಗಿದೆ.",
        marketAvgModal: "ಸರಾಸರಿ ಮಾದರಿ ಬೆಲೆ",
        marketBestMarket: "ಗರಿಷ್ಠ ಬೆಲೆಯ ಮಂಡಿ",
        marketRecordCount: "ಮಾರುಕಟ್ಟೆಗಳ ಸಂಖ್ಯೆ",
        marketCols: { crop: "ಬೆಳೆ", market: "ಮಂಡಿ / ಮಾರುಕಟ್ಟೆ", range: "ಕನಿಷ್ಠ – ಗರಿಷ್ಠ", modal: "ಮಾದರಿ ಬೆಲೆ", date: "ದಿನಾಂಕ", source: "ಮೂಲ" },
        marketSources: { agmarknet_live: "Agmarknet ಲೈವ್", farmer_entry: "ರೈತರ ದಾಖಲೆ", sample_reference: "ಮಾದರಿ ಉಲ್ಲೇಖ" },

        monitoringEyebrow: "ಆರಂಭಿಕ ಬೆಳೆ ಒತ್ತಡ ಪತ್ತೆ",
        monitoringTitle: "ಎಲೆ ಚಿತ್ರ ಒತ್ತಡ ವಿಶ್ಲೇಷಕ",
        monitoringSubtitle: "HSV ಮತ್ತು Excess-Green ಆಪ್ಟಿಕಲ್ ಪರಿಶೀಲನೆಗಾಗಿ ಎಲೆಯ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
        leafModelBadge: "CV ಆಪ್ಟಿಕಲ್ ಪರಿಶೀಲನೆ",
        lblLeafCrop: "ಬೆಳೆ",
        lblLeafField: "ಹೊಲ",
        lblLeafFile: "ಎಲೆಯ ಚಿತ್ರ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ (PNG, JPG, WEBP)",
        scanLeafBtn: "🔬 ಎಲೆ ಆರೋಗ್ಯ ವಿಶ್ಲೇಷಿಸಿ",
        scanningLeafBtn: "ವಿಶ್ಲೇಷಿಸಲಾಗುತ್ತಿದೆ...",
        leafResultEyebrow: "ಅಳತೆ ಮಾಡಿದ ಪಿಕ್ಸೆಲ್ ವಿಶ್ಲೇಷಣೆ",
        leafConditionDefault: "ಪರಿಶೀಲಿಸಲು ಎಲೆಯ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ",
        leafSeverityNotScanned: "ಸ್ಕ್ಯಾನ್ ಮಾಡಿಲ್ಲ",
        leafRecHeading: "ತಡೆಗಟ್ಟುವಿಕೆ ಮತ್ತು ಕ್ರಮದ ಮಾರ್ಗದರ್ಶನ",
        leafDefaultRec: "ಎಲೆಯನ್ನು ಸ್ಕ್ಯಾನ್ ಮಾಡಿದ ನಂತರ ಪಿಕ್ಸೆಲ್ ವಿಶ್ಲೇಷಣೆ ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತದೆ.",
        leafLimitationsNote: "ವಿಧಾನ: HSV ಮತ್ತು Excess Green (ExG) ಆಪ್ಟಿಕಲ್ ಪಿಕ್ಸೆಲ್ ವಿಶ್ಲೇಷಣೆ (ತರಬೇತಿ ಪಡೆದ ನ್ಯೂರಲ್ ನೆಟ್‌ವರ್ಕ್ ಅಲ್ಲ).",
        leafHistoryHeading: "ಇತ್ತೀಚಿನ ಎಲೆ ಒತ್ತಡ ಸ್ಕ್ಯಾನ್‌ಗಳು",
        leafHistoryEmpty: "ಇನ್ನೂ ಯಾವುದೇ ಎಲೆ ಸ್ಕ್ಯಾನ್ ದಾಖಲಾಗಿಲ್ಲ.",
        leafScanComplete: "ಎಲೆ ಒತ್ತಡ ಪರಿಶೀಲನೆ ಪೂರ್ಣಗೊಂಡು ಉಳಿಸಲಾಗಿದೆ.",
        leafBarHealthy: "ಆರೋಗ್ಯಕರ ಹಸಿರು ಎಲೆ",
        leafBarYellow: "ಹಳದಿ ಬಣ್ಣ (ಸಾರಜನಕ ಕೊರತೆ ಸಂಕೇತ)",
        leafBarNecrotic: "ಕಂದು/ಕಪ್ಪು ಚುಕ್ಕೆಗಳು (ಶಿಲೀಂಧ್ರ ಸಂಕೇತ)",
        leafBarPale: "ತಿಳಿ/ಕೀಟ ಹಾನಿ ಪಿಕ್ಸೆಲ್‌ಗಳು",

        recEyebrow: "ನಿರ್ಧಾರ ಬೆಂಬಲ",
        recTitle: "ಕೃಷಿ ಶಿಫಾರಸುಗಳು",
        recRuleNote: "ನಮೂದಿಸಿದ ಮಣ್ಣಿನ ಮೌಲ್ಯಗಳು, ಬೆಳೆ ಮಾರ್ಗಸೂಚಿ ಮತ್ತು ಲೈವ್ ಹವಾಮಾನವನ್ನು ಬಳಸುವ ನಿಯಮ-ಆಧಾರಿತ ಪರಿಶೀಲನೆ.",
        recPlaceholder: "ಕೃಷಿ ವಿಶ್ಲೇಷಣೆಯ ನಂತರ ಶಿಫಾರಸುಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ.",
        recCardTitles: {
            irrigation: "💧 ನೀರಾವರಿ ಮಾರ್ಗದರ್ಶನ",
            soil: "🌱 ಮಣ್ಣಿನ ಸ್ಥಿತಿ",
            nutrients: "🧪 NPK ಪೋಷಕಾಂಶ ಸ್ಥಿತಿ",
            weather_warning: "🌦️ ಹವಾಮಾನ ಎಚ್ಚರಿಕೆ",
            water_schedule: "🚿 ನೀರಾವರಿ ವೇಳಾಪಟ್ಟಿ"
        },
        recReasonLabel: "ಕಾರಣ",
        recMoistureLowMsg: "ನಮೂದಿಸಿದ ಮಣ್ಣಿನ ತೇವಾಂಶ ಕಡಿಮೆಯಾಗಿದೆ. ನೀರಾವರಿ ಅಗತ್ಯವಿದೆಯೇ ಎಂದು ನಿರ್ಧರಿಸುವ ಮೊದಲು ಬೇರು ವಲಯದ ತೇವಾಂಶವನ್ನು ಪರಿಶೀಲಿಸಿ.",
        recMoistureLowReason: "ನಿಯಮ-ಆಧಾರಿತ ಪರಿಶೀಲನೆ: ನಮೂದಿಸಿದ ತೇವಾಂಶ ಮೌಲ್ಯ 30% ಕ್ಕಿಂತ ಕಡಿಮೆ ಇದೆ.",
        recMoistureHighMsg: "ನಮೂದಿಸಿದ ಮಣ್ಣಿನ ತೇವಾಂಶ ಹೆಚ್ಚಾಗಿದೆ. ನೀರು ಹರಿದುಹೋಗುವಿಕೆಯನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಅನಗತ್ಯ ನೀರಾವರಿಯನ್ನು ತಪ್ಪಿಸಿ.",
        recMoistureHighReason: "ನಿಯಮ-ಆಧಾರಿತ ಪರಿಶೀಲನೆ: ನಮೂದಿಸಿದ ತೇವಾಂಶ ಮೌಲ್ಯ 75% ಕ್ಕಿಂತ ಹೆಚ್ಚು ಇದೆ.",
        recMoistureOkMsg: "ನಮೂದಿಸಿದ ಮಣ್ಣಿನ ತೇವಾಂಶ ಪ್ರಾಥಮಿಕ ಪರಿಶೀಲನಾ ಮಿತಿಯೊಳಗಿದೆ. ನಿಯಮಿತವಾಗಿ ಗಮನಿಸಿ.",
        recMoistureOkReason: "ನಿಯಮ-ಆಧಾರಿತ ಪರಿಶೀಲನೆ: ನಮೂದಿಸಿದ ಮೌಲ್ಯ 30% ಮತ್ತು 75% ನಡುವೆ ಇದೆ.",
        recSoilReason: "pH ಅನ್ನು ವಿವರಣಾತ್ಮಕವಾಗಿ ವರ್ಗೀಕರಿಸಲಾಗುತ್ತದೆ ಮತ್ತು ಹೊಂದಿಸಿದಾಗ ಮಾತ್ರ ಬೆಳೆ ಮಾರ್ಗಸೂಚಿಯೊಂದಿಗೆ ಹೋಲಿಸಲಾಗುತ್ತದೆ.",
        recNutrientReason: "ಹೊಂದಿಸಲಾದ ಬೆಳೆ ಮಾರ್ಗಸೂಚಿ ಮತ್ತು pH ರಸಾಯನಶಾಸ್ತ್ರದೊಂದಿಗೆ ಮಾತ್ರ ಹೋಲಿಕೆ.",
        recWeatherLiveReason: "ನೀಡಿದ ನಿರ್ದೇಶಾಂಕಗಳಿಗಾಗಿ ಪ್ರಸ್ತುತ Open-Meteo ಮುನ್ಸೂಚನೆಯ ಮೇಲಿನ ಪರಿಶೀಲನೆ.",
        recWeatherUnavailableMsg: "ಲೈವ್ ಹವಾಮಾನ ಲಭ್ಯವಿಲ್ಲ. ಈ ವಿಶ್ಲೇಷಣೆಯನ್ನು ಹವಾಮಾನ ಮುನ್ಸೂಚನೆಯಾಗಿ ಬಳಸಬೇಡಿ.",
        recScheduleReason: "FAO-56 Kc, ನೀರಾವರಿ ದಕ್ಷತೆ ಮತ್ತು Open-Meteo ET0/ಮಳೆ ಆಧಾರಿತ ಲೆಕ್ಕಾಚಾರ.",

        scenarioEyebrow: "ರೈತರ ನಿರ್ಧಾರ ಅನ್ವೇಷಕ",
        scenarioTitle: "ನೀರಾವರಿ ನಿರ್ಧಾರ ಸನ್ನಿವೇಶ ಕ್ಯಾಲ್ಕುಲೇಟರ್",
        scenarioSubtitle: "ನೀವು ನಮೂದಿಸಿದ ಮಣ್ಣಿನ ತೇವಾಂಶ ಮತ್ತು Open-Meteo ಹವಾಮಾನ ಮುನ್ಸೂಚನೆಯನ್ನು ಬಳಸಿ ನಿರ್ಧಾರಗಳನ್ನು ಹೋಲಿಸಿ.",
        thScenarioDecision: "ನಿರ್ಧಾರ",
        thScenarioConsideration: "ನಿರೀಕ್ಷಿತ ಪರಿಗಣನೆ",
        thScenarioContext: "ಪ್ರಸ್ತುತ ಹೊಲ ಮತ್ತು ಹವಾಮಾನ ಸಂದರ್ಭ",
        scenarioOptions: {
            irrigate_today: { title: "ಇಂದು ನೀರು ಹಾಯಿಸಿ", consideration: "ಮಣ್ಣಿನ ತೇವಾಂಶ ಸುಧಾರಿಸಬಹುದು" },
            wait_for_rain: { title: "ಮಳೆಗಾಗಿ ಕಾಯಿರಿ", consideration: "ಮಳೆ ಬಂದರೆ ಅನಗತ್ಯ ನೀರು ಹಾಯಿಸುವುದನ್ನು ತಪ್ಪಿಸಬಹುದು" },
            check_tomorrow: { title: "ನಾಳೆ ಪರಿಶೀಲಿಸಿ", consideration: "ಪ್ರಸ್ತುತ ಪರಿಸ್ಥಿತಿಗಳು ಅನಿಶ್ಚಿತವಾಗಿದ್ದಾಗ ಉಪಯುಕ್ತ" }
        },
        scenarioCtxIrrigateLow: (m) => `ನಮೂದಿಸಿದ ತೇವಾಂಶ ${m}% (30% ಮಿತಿಗಿಂತ ಕಡಿಮೆ). ಮಳೆ ಹತ್ತಿರದಲ್ಲೇ ಇಲ್ಲದಿದ್ದರೆ ನೀರಾವರಿ ಸಹಾಯ ಮಾಡಬಹುದು.`,
        scenarioCtxIrrigateHigh: (m) => `ನಮೂದಿಸಿದ ತೇವಾಂಶ ${m}% (75% ಮಿತಿಗಿಂತ ಹೆಚ್ಚು). ಇಂದು ಹೆಚ್ಚು ನೀರು ಹಾಕುವುದರಿಂದ ನೀರು ನಿಲ್ಲುವ ಅಪಾಯವಿದೆ.`,
        scenarioCtxIrrigateOk: (m) => `ನಮೂದಿಸಿದ ತೇವಾಂಶ ${m}% (30%–75% ಮಿತಿಯೊಳಗೆ). ಹೊಲದಲ್ಲಿ ಒಣಗುವಿಕೆ ಕಂಡುಬರದಿದ್ದರೆ ಹೆಚ್ಚುವರಿ ನೀರಾವರಿ ಬೇಕಾಗದಿರಬಹುದು.`,
        scenarioCtxIrrigateNoSoil: "ಇಂದಿನ ನೀರಾವರಿ ನಿಮ್ಮ ಮಣ್ಣಿನ ಸ್ಥಿತಿಗೆ ಹೇಗೆ ಹೊಂದುತ್ತದೆ ಎಂದು ನೋಡಲು ಮಣ್ಣಿನ ತೇವಾಂಶವನ್ನು ನಮೂದಿಸಿ.",
        scenarioCtxWaitHighRain: (prob, mm) => `Open-Meteo ಪ್ರಕಾರ ${prob ?? "--"}% ಮಳೆ ಸಾಧ್ಯತೆ ಮತ್ತು ${mm ?? "--"} mm ಮಳೆ ಇದೆ — ಕಾಯುವುದರಿಂದ ನೀರು ಉಳಿಸಬಹುದು.`,
        scenarioCtxWaitLowRain: (prob, mm) => `Open-Meteo ಪ್ರಕಾರ ${prob ?? "--"}% ಮಳೆ ಸಾಧ್ಯತೆ ಮತ್ತು ${mm ?? "--"} mm ಮಳೆ ಇದೆ — ಶೀಘ್ರ ಮಳೆ ಸಾಧ್ಯತೆ ಕಡಿಮೆ.`,
        scenarioCtxWaitNoWeather: "ಲೈವ್ Open-Meteo ಮುನ್ಸೂಚನೆ ಇನ್ನೂ ಲೋಡ್ ಆಗಿಲ್ಲ.",
        scenarioCtxCheckWeather: (maxT, prob) => `ನಾಳೆ ${maxT !== null && maxT !== undefined ? `${maxT}°C ಗರಿಷ್ಠ ತಾಪಮಾನ` : "ಹೊಲದ ತೇವಾಂಶ"} ಮತ್ತು ${prob !== null && prob !== undefined ? `${prob}% ಮಳೆ ಸಾಧ್ಯತೆ` : "ಸ್ಥಳೀಯ ಹವಾಮಾನ"} ಗಮನಿಸುತ್ತಾ ನಿರ್ಧರಿಸಲು ಉಪಯುಕ್ತ.`,
        scenarioCtxCheckNoData: "ನಾಳೆಯ ಮಣ್ಣು ಮತ್ತು ಹವಾಮಾನ ಪರಿಸ್ಥಿತಿಗಳನ್ನು ಹೋಲಿಸಲು ಮಣ್ಣಿನ ಮಾಪನಗಳು ಮತ್ತು ನಿರ್ದೇಶಾಂಕಗಳನ್ನು ನಮೂದಿಸಿ.",

        voiceTitle: "ಧ್ವನಿ ಸಹಾಯಕ",
        voiceSubtitle: "ಆಯ್ಕೆಮಾಡಿದ ಭಾಷೆಯಲ್ಲಿ ನಿಮ್ಮ ಇತ್ತೀಚಿನ ಕೃಷಿ ಶಿಫಾರಸುಗಳನ್ನು ಕೇಳಿ.",
        voiceNeedAnalysis: "ಧ್ವನಿ ಸಹಾಯಕವನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಲು ವಿಶ್ಲೇಷಣೆ ಅಥವಾ ಎಲೆ ಸ್ಕ್ಯಾನ್ ಪೂರ್ಣಗೊಳಿಸಿ.",
        voiceReady: "ಆಡಿಯೋ ಸಾರಾಂಶ ಸಿದ್ಧವಾಗಿದೆ. ಕೇಳಲು ಬಟನ್ ಒತ್ತಿರಿ.",
        listenBtn: "🔊 ಕನ್ನಡದಲ್ಲಿ ಕೇಳಿ",
        listenFallbackBtn: "🔊 ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ ಕೇಳಿ (ಪರ್ಯಾಯ)",
        stopVoiceBtn: "⏹ ನಿಲ್ಲಿಸಿ",
        voiceUnsupported: "ಈ ಬ್ರೌಸರ್ ಧ್ವನಿ ಸಂಶ್ಲೇಷಣೆಯನ್ನು ಬೆಂಬಲಿಸುವುದಿಲ್ಲ.",
        voiceNoNativeVoice: (langName) =>
            `ಈ ಸಾಧನ ಅಥವಾ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ${langName} ಧ್ವನಿ ಲಭ್ಯವಿಲ್ಲ. ನಾವು ${langName} ಪಠ್ಯವನ್ನು ಇಂಗ್ಲಿಷ್ ಧ್ವನಿಯಲ್ಲಿ ಓದುವುದಿಲ್ಲ. ಕೆಳಗಿನ ಇಂಗ್ಲಿಷ್ ಪರ್ಯಾಯ ಆಡಿಯೋ ಬಟನ್ ಬಳಸಬಹುದು.`,
        voiceNoEnglishVoice: "ಈ ಸಾಧನ ಅಥವಾ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಇಂಗ್ಲಿಷ್ ಧ್ವನಿ ಲಭ್ಯವಿಲ್ಲ.",
        voiceSpeaking: (langName) => `${langName} ಭಾಷೆಯಲ್ಲಿ ಶಿಫಾರಸುಗಳನ್ನು ಓದಲಾಗುತ್ತಿದೆ...`,
        voiceDone: "ಧ್ವನಿ ಓದು ಪೂರ್ಣಗೊಂಡಿದೆ.",
        voiceStopped: "ಧ್ವನಿ ಓದು ನಿಲ್ಲಿಸಲಾಗಿದೆ.",
        voiceError: "ಧ್ವನಿ ಪ್ಲೇಬ್ಯಾಕ್ ವಿಫಲವಾಗಿದೆ.",
        langDisplayName: "ಕನ್ನಡ",

        heroPhotoTitle: "ಮಣ್ಣು ಪರಿಶೀಲಿಸಿ, ನೀರು ಉಳಿಸಿ ಮತ್ತು ಬೆಳೆ ಆರೋಗ್ಯ ರಕ್ಷಿಸಿ",
        heroPhotoSubtitle: "ಡ್ರಿಪ್ ನೀರಾವರಿ ದಕ್ಷತೆ, ಬೆಳೆ-ನಿರ್ದಿಷ್ಟ NPK ಮಿತಿಗಳು, ಮಂಡಿ ಬೆಲೆಗಳು ಮತ್ತು ಎಲೆ ಆರೋಗ್ಯ ತಪಾಸಣೆಯನ್ನು ಕನ್ನಡ, ಇಂಗ್ಲಿಷ್ ಅಥವಾ ಹಿಂದಿಯಲ್ಲಿ ಬಳಸಿ.",
        lblCropVisualPick: "ಚಿತ್ರದ ಮೂಲಕ ಬೆಳೆ ಆಯ್ಕೆಮಾಡಿ:",
        lblLeafSamples: "ಅಥವಾ ಪರೀಕ್ಷಿಸಲು ಮಾದರಿ ಎಲೆ ಚಿತ್ರದ ಮೇಲೆ ಕ್ಲಿಕ್ ಮಾಡಿ:",
        leafSampleHealthy: "ಆರೋಗ್ಯಕರ ಎಲೆ",
        leafSampleChlorosis: "ಹಳದಿ ಎಲೆ (ಕಡಿಮೆ N)",
        leafSampleBlight: "ಶಿಲೀಂಧ್ರ ಚುಕ್ಕೆ ಎಲೆ",

        alertsEyebrow: "ಎಚ್ಚರಿಕೆಗಳು ಮತ್ತು ಸೂಚನೆಗಳು",
        alertsTitle: "ರೈತರ ಎಚ್ಚರಿಕೆಗಳು ಮತ್ತು ಸೂಚನೆಗಳು",
        alertsSubtitle: "ಹೆಚ್ಚುವರಿ ನೀರಾವರಿ, ಮಣ್ಣಿನ ತೇವಾಂಶ, ಗೊಬ್ಬರ, ರೋಗ, ಕೀಟ ಮತ್ತು ಹವಾಮಾನ ಎಚ್ಚರಿಕೆಗಳು ವೆಬ್‌ಸೈಟ್‌ನಲ್ಲೇ ನೇರವಾಗಿ ಕಾಣಿಸುತ್ತವೆ.",
        testAlertBtn: "🚨 ಪರೀಕ್ಷಾ ನೀರಾವರಿ ಎಚ್ಚರಿಕೆ",
        markAllReadBtn: "✓ ಎಲ್ಲವನ್ನೂ ಓದಿದಂತೆ ಗುರುತಿಸಿ",
        alertsEmpty: "ಇನ್ನೂ ಯಾವುದೇ ಎಚ್ಚರಿಕೆಗಳಿಲ್ಲ.",
        alertFeedHeading: "ಕೃಷಿ ಎಚ್ಚರಿಕೆಗಳು",
        lblAlertTypeFilter: "ಎಚ್ಚರಿಕೆ ಪ್ರಕಾರ ಫಿಲ್ಟರ್",
        btnViewDetails: "ವಿವರಗಳನ್ನು ನೋಡಿ",
        btnMarkRead: "ಓದಿದಂತೆ ಗುರುತಿಸಿ",
        btnResolve: "ಪರಿಹರಿಸಿ",

        historyEyebrow: "ಉಳಿಸಿದ ದಾಖಲೆಗಳು",
        historyTitle: "ವಿಶ್ಲೇಷಣಾ ಇತಿಹಾಸ",
        historyBtn: "ಇತಿಹಾಸ ಲೋಡ್ ಮಾಡಿ",
        historyLoading: "ಉಳಿಸಿದ ವಿಶ್ಲೇಷಣಾ ಇತಿಹಾಸವನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...",
        historyEmpty: "ಇನ್ನೂ ಯಾವುದೇ ವಿಶ್ಲೇಷಣಾ ದಾಖಲೆಗಳು ಕಂಡುಬಂದಿಲ್ಲ.",
        historyCols: { timestamp: "ಸಮಯ", crop: "ಬೆಳೆ", moisture: "ತೇವಾಂಶ", ph: "pH", npk: "N / P / K", status: "ಮೂಲ" },

        feedbackEyebrow: "ರೈತರ ಅನುಭವ",
        feedbackTitle: "ರೈತರ ಪ್ರತಿಕ್ರಿಯೆ",
        lblHelpful: "ಶಿಫಾರಸುಗಳು ಉಪಯುಕ್ತವಾಗಿದ್ದವೇ?",
        lblCompleted: "ಸೂಚಿಸಿದ ಕ್ರಮವನ್ನು ನೀವು ಪೂರ್ಣಗೊಳಿಸಿದ್ದೀರಾ?",
        optYes: "ಹೌದು",
        optNo: "ಇಲ್ಲ",
        lblComments: "ಟಿಪ್ಪಣಿಗಳು",
        phComments: "ನಿಮ್ಮ ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ಹಂಚಿಕೊಳ್ಳಿ",
        submitFeedbackBtn: "ಪ್ರತಿಕ್ರಿಯೆ ಸಲ್ಲಿಸಿ",
        feedbackSuccess: "ಧನ್ಯವಾದಗಳು! ನಿಮ್ಮ ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ಉಳಿಸಲಾಗಿದೆ.",
        footerText: "FarmPulse AI · ಸ್ಮಾರ್ಟ್ ಕೃಷಿ ನಿರ್ವಹಣಾ ವ್ಯವಸ್ಥೆ"
    },

    hi: {
        brandSubtitle: "स्मार्ट कृषि बुद्धिमत्ता",
        sidebarFooter: "कृषि • डेटा • बुद्धिमत्ता",
        navDashboard: "डैशबोर्ड",
        navAnalysis: "खेत विश्लेषण",
        navWater: "पानी और खेत",
        navSoil: "मिट्टी और NPK",
        navMl: "ML फसल भविष्यवक्ता",
        navWeather: "मौसम पूर्वानुमान",
        navMarket: "मंडी भाव",
        navMonitoring: "पत्ती तनाव AI",
        navRecommendations: "सिफारिशें",
        navAlerts: "चेतावनियाँ",
        navHistory: "इतिहास",
        navFeedback: "प्रतिक्रिया",

        topbarEyebrow: "FARMPULSE AI प्लेटफॉर्म",
        topbarTitle: "स्मार्ट कृषि डैशबोर्ड",
        topbarSubtitle: "अपनी मिट्टी समझें, पानी बचाएँ, मंडी भाव देखें और फसल तनाव पहचानें।",
        languageLabel: "भाषा",
        farmerLoginBtn: "किसान लॉगिन",
        backendChecking: "बैकएंड जाँचा जा रहा है...",
        backendConnected: "बैकएंड जुड़ा हुआ है",
        backendUnavailable: "बैकएंड उपलब्ध नहीं है",

        overviewEyebrow: "केंद्रीकृत सारांश",
        overviewTitle: "फार्म डैशबोर्ड",
        noAnalysisYet: "अभी कोई विश्लेषण नहीं",
        updatedPrefix: "अपडेट किया गया",
        lblSelectedCrop: "चयनित फसल",
        subSelectedCrop: "वर्तमान विश्लेषण",
        lblSoilMoisture: "मिट्टी की नमी",
        subSoilMoisture: "दर्ज किया गया माप",
        lblSoilPh: "मिट्टी का pH",
        awaitingData: "डेटा की प्रतीक्षा है",
        lblRainProb: "बारिश की संभावना",
        subRainProb: "Open-Meteo पूर्वानुमान",
        lblWaterSavedDash: "पानी की बचत",
        subWaterSavedDash: "फ्लड सिंचाई की तुलना में",
        subWaterSavingsPct: "फ्लड सिंचाई की तुलना में",
        lblCropMonitoring: "पत्ती स्वास्थ्य स्थिति",
        readyForScan: "स्कैन के लिए तैयार",
        subCropMonitoring: "पत्ती की तस्वीर अपलोड करें",
        latestInsightEyebrow: "नवीनतम जानकारी",
        latestInsightTitle: "कृषि सिफारिश",
        latestRecPlaceholder: "सिफारिशें प्राप्त करने के लिए खेत का विवरण दर्ज करें।",

        analysisEyebrow: "इनपुट डेटा",
        analysisTitle: "खेत विश्लेषण",
        analysisSubtitle: "मिट्टी के मान और निर्देशांक दर्ज करें, या IoT सेंसर रीडिंग सिमुलेट करें।",
        simulateSensorBtn: "📡 सेंसर सिमुलेट करें",
        simulationBannerText: "सिमुलेटेड सेंसर मान लोड किए गए हैं (कोई भौतिक IoT हार्डवेयर नहीं जुड़ा है)।",
        lblFieldSelect: "खेत / प्लॉट",
        lblCrop: "फसल",
        optSelectCrop: "फसल चुनें",
        lblMoisture: "मिट्टी की नमी (%)",
        lblPh: "मिट्टी का pH",
        lblNitrogen: "Nitrogen (N)",
        lblPhosphorus: "Phosphorus (P)",
        lblPotassium: "Potassium (K)",
        lblLatitude: "खेत का अक्षांश (Latitude)",
        lblLongitude: "खेत का देशांतर (Longitude)",
        phMoisture: "उदा. 42",
        phPh: "उदा. 6.5",
        phNitrogen: "उदा. 50",
        phPhosphorus: "उदा. 30",
        phPotassium: "उदा. 40",
        phCoord: "लाइव मौसम के लिए आवश्यक",
        analysisHelp: "संभव हो तो वास्तविक मिट्टी परीक्षण मानों का उपयोग करें। स्थानीय मौसम के लिए दोनों निर्देशांक दर्ज करें।",
        analyzeBtn: "मेरा खेत विश्लेषण करें",
        analyzingBtn: "विश्लेषण हो रहा है...",
        checkWeatherBtn: "केवल मौसम जाँचें",
        checkingWeatherBtn: "मौसम लोड हो रहा है...",
        analyzingMsg: "मिट्टी का विश्लेषण और मौसम पूर्वानुमान प्राप्त किया जा रहा है...",
        analysisSuccess: "विश्लेषण पूरा हुआ और सफलतापूर्वक सहेजा गया।",
        weatherCheckCoordsRequired: "मौसम जाँचने के लिए वैध अक्षांश और देशांतर दोनों दर्ज करें।",
        weatherCheckDone: "Open-Meteo से मौसम पूर्वानुमान अपडेट हो गया।",
        weatherCheckUnavailable: "Open-Meteo से लाइव मौसम प्राप्त नहीं किया जा सका।",

        errSelectCrop: "कृपया एक फसल चुनें।",
        errMoisture: "नमी 0 और 100 के बीच होनी चाहिए।",
        errPh: "pH मान 0 और 14 के बीच होना चाहिए।",
        errNutrient: "एक वैध गैर-ऋणात्मक संख्या होनी चाहिए।",
        errBothCoords: "मौसम के लिए अक्षांश और देशांतर दोनों दर्ज करें।",
        errLatitude: "अक्षांश -90 और 90 के बीच होना चाहिए।",
        errLongitude: "देशांतर -180 और 180 के बीच होना चाहिए।",
        errRequestFailed: "सर्वर अनुरोध विफल रहा।",
        errBackendUnreachable: "Flask बैकएंड सर्वर तक पहुँचा नहीं जा सका। सुनिश्चित करें कि app.py http://127.0.0.1:5000 पर चल रहा है।",

        waterEyebrow: "इनपुट और जल प्रबंधन",
        waterTitle: "स्मार्ट सिंचाई और जल बचत",
        waterSubtitle: "पानी की खपत ट्रैक करें, अधिक सिंचाई पहचानें और फसल-विशिष्ट सिंचाई समय-सारणी बनाएँ।",
        lblTotalWaterUsed: "कुल दिया गया पानी",
        subTotalWaterUsed: "दर्ज सत्र",
        lblTotalWaterSaved: "अनुमानित पानी बचत",
        lblOverIrrigationCount: "अधिक सिंचाई अलर्ट",
        subOverIrrigation: "चिह्नित घटनाएँ",
        lblDailyCropNeed: "अनुशंसित दैनिक आवश्यकता",
        waterLogHeading: "सिंचाई दर्ज करें और अधिक पानी जाँचें",
        lblWaterField: "खेत",
        lblWaterMethod: "सिंचाई विधि",
        lblWaterArea: "क्षेत्रफल (एकड़)",
        lblWaterApplied: "दिया गया पानी (लीटर)",
        logWaterBtn: "पानी उपयोग दर्ज करें",
        calcScheduleBtn: "फसल सिंचाई गणना",
        waterScheduleTitle: "स्मार्ट सिंचाई अनुसूची",
        waterScheduleDefault: "खेत चुनें या फसल सिंचाई गणना दबाएँ।",
        addFieldHeading: "नया खेत / प्लॉट जोड़ें",
        lblNewFieldName: "खेत का नाम",
        lblNewFieldCrop: "फसल",
        lblNewFieldArea: "क्षेत्रफल (एकड़)",
        lblNewFieldMethod: "विधि",
        addFieldBtn: "खेत सहेजें",
        waterChartTitle: "दिया गया पानी बनाम फ्लड बेसलाइन (लीटर)",
        waterChartEmpty: "पानी उपयोग और बचत देखने के लिए सिंचाई सत्र दर्ज करें।",
        waterLoggedOk: "सिंचाई अनुशंसित जल सीमा के भीतर है।",
        waterLoggedOver: "अधिक सिंचाई चेतावनी दर्ज की गई!",
        fieldSavedOk: "खेत सफलतापूर्वक सहेजा गया।",
        waterChartAppliedLabel: "दिया गया पानी (L)",
        waterChartBaselineLabel: "फ्लड बेसलाइन (L)",
        waterCols: { field: "खेत", crop: "फसल", method: "विधि", applied: "उपयोग", saved: "बचत", status: "स्थिति" },
        waterStatusOk: "संतुलित",
        waterStatusOver: "अधिक सिंचाई",

        soilEyebrow: "मिट्टी की जानकारी",
        soilTitle: "मिट्टी का pH, NPK और उर्वरक मार्गदर्शन",
        soilSubtitle: "पोषक तत्वों की तुलना फसल मार्गदर्शन और मिट्टी के pH रसायन पर आधारित है।",
        soilPhHeading: "मिट्टी की pH स्थिति",
        awaitingAnalysis: "विश्लेषण की प्रतीक्षा है",
        soilPhDefaultMsg: "मिट्टी का pH विवरण देखने के लिए अपने खेत के माप सबमिट करें।",
        soilPhComparisonPrefix: "फसल-विशिष्ट pH तुलना",
        notChecked: "जाँचा नहीं गया",
        nutrientDefaultMsg: "विश्लेषण की प्रतीक्षा है।",
        lblNitrogenTitle: "नाइट्रोजन (Nitrogen)",
        lblPhosphorusTitle: "फॉस्फोरस (Phosphorus)",
        lblPotassiumTitle: "पोटैशियम (Potassium)",
        guidanceSourceLabel: "मार्गदर्शन स्रोत",
        unconfiguredSourceText: "कॉन्फ़िगर नहीं किया गया - स्थानीय मिट्टी परीक्षण या कृषि विस्तार मार्गदर्शन जोड़ें",
        fertilizerHeading: "उर्वरक और पोषक तत्व प्रबंधन नोट्स",
        fertilizerDefault: "pH-आधारित उर्वरक मार्गदर्शन देखने के लिए खेत विश्लेषण सबमिट करें।",
        moistureTrendTitle: "मिट्टी नमी और pH रुझान",
        moistureTrendEmpty: "हालिया विश्लेषण की नमी रीडिंग यहाँ दिखाई देंगी।",
        trendMoistureLabel: "मिट्टी की नमी (%)",
        trendPhLabel: "मिट्टी का pH",

        phConditionMap: { "Acidic": "अम्लीय (Acidic)", "Near-neutral": "लगभग तटस्थ (Near-neutral)", "Alkaline": "क्षारीय (Alkaline)" },
        statusMap: { "Low": "कम", "High": "अधिक", "Within range": "सीमा के भीतर", "Not configured": "कॉन्फ़िगर नहीं" },
        nutrientRangeNotConfigured: "फसल-विशिष्ट संदर्भ सीमा अभी कॉन्फ़िगर नहीं की गई है।",
        nutrientBelowRange: "निर्धारित सीमा से कम",
        nutrientAboveRange: "निर्धारित सीमा से अधिक",
        nutrientWithinRange: "निर्धारित सीमा के भीतर",
        soilMsgTemplate: (cond, val, phStatus, unconfigured) =>
            `मिट्टी का pH ${cond} (${val}) है। फसल-विशिष्ट pH तुलना: ${phStatus}।` +
            (unconfigured ? " फसल-विशिष्ट तुलना के लिए crop_guidance.json में फसल pH सीमा कॉन्फ़िगर करें।" : ""),

        mlEyebrow: "मशीन लर्निंग · प्रशिक्षित डेटासेट",
        mlTitle: "ML फसल उपयुक्तता भविष्यवक्ता",
        mlSubtitle: "22 फसलों के 2,200 मिट्टी और जलवायु नमूनों पर प्रशिक्षित Random Forest मॉडल (Crop_recommendation.csv)।",
        mlModelBadge: "RandomForest तैयार",
        mlInputHeading: "मिट्टी और जलवायु इनपुट",
        lblMlN: "नाइट्रोजन (N)",
        lblMlP: "फॉस्फोरस (P)",
        lblMlK: "पोटैशियम (K)",
        lblMlPh: "मिट्टी का pH",
        lblMlTemp: "तापमान (°C)",
        lblMlHum: "आर्द्रता (%)",
        lblMlRain: "मौसमी बारिश (mm)",
        mlPredictBtn: "🤖 उपयुक्त फसलें सुझाएँ",
        mlResultEyebrow: "मॉडल आउटपुट (predict_proba)",
        mlTopCropDefault: "पूर्वानुमान या खेत विश्लेषण चलाएँ",
        mlPredictedSuccess: "Random Forest फसल उपयुक्तता पूर्वानुमान अपडेट हुआ।",

        weatherEyebrow: "मौसम बुद्धिमत्ता",
        weatherTitle: "मौसम-आधारित खेती",
        weatherSubtitle: "Open-Meteo से लाइव पूर्वानुमान और FAO वाष्पीकरण (ET₀)।",
        providerNotLoaded: "लोड नहीं हुआ",
        providerLive: "Open-Meteo लाइव",
        providerUnavailable: "उपलब्ध नहीं",
        lblCurrentTemp: "वर्तमान तापमान",
        lblWeatherRainProb: "बारिश की संभावना",
        lblExpectedRainfall: "आज संभावित बारिश",
        lblMaxTemp: "अधिकतम तापमान",
        lblWeatherEt0: "वाष्पीकरण (ET₀)",
        weatherWarningsTitle: "मौसम चेतावनियाँ",
        weatherDefaultWarning: "पूर्वानुमान लोड करने के लिए निर्देशांक दर्ज करें और विश्लेषण सबमिट करें।",
        weatherChartTitle: "तीन-दिवसीय बारिश पूर्वानुमान",
        weatherChartEmpty: "मौसम लोड होने के बाद तीन दिन का पूर्वानुमान यहाँ दिखाई देगा।",
        chartRainfallLabel: "अनुमानित बारिश (mm)",
        chartProbLabel: "बारिश संभावना (%)",
        chartRainAxis: "बारिश (mm)",
        chartProbAxis: "संभावना (%)",
        forecastRainLabel: "बारिश",
        forecastProbLabel: "संभावना",
        forecastTempLabel: "तापमान",
        unavailable: "उपलब्ध नहीं",
        weatherStatusLive: "Open-Meteo से लाइव पूर्वानुमान प्राप्त हुआ।",
        weatherStatusUnavailable: "लाइव मौसम अस्थायी रूप से उपलब्ध नहीं है।",
        weatherStatusNoCoords: "स्थानीय पूर्वानुमान प्राप्त करने के लिए दोनों निर्देशांक दर्ज करें।",
        weatherWarnCodes: {
            high_rain_prob: "बारिश की उच्च संभावना का पूर्वानुमान है। खेत की जल निकासी जाँचें।",
            meaningful_rain: "महत्वपूर्ण वर्षा का पूर्वानुमान है। अनावश्यक सिंचाई से बचें।",
            high_max_temp: "दिन के उच्च तापमान का पूर्वानुमान है। फसल और मिट्टी की नमी की निगरानी करें।",
            none: "उपलब्ध पूर्वानुमान द्वारा कोई मौसम चेतावनी सक्रिय नहीं हुई।",
            unavailable: "मौसम पूर्वानुमान प्राप्त नहीं किया जा सका।",
            no_coordinates: "निर्देशांक नहीं दिए जाने के कारण मौसम पूर्वानुमान का अनुरोध नहीं किया गया।"
        },

        marketEyebrow: "बाजार और केंद्रीकृत डेटा",
        marketTitle: "मंडी भाव और बाजार जानकारी",
        marketSubtitle: "कॉन्फ़िगर होने पर लाइव Agmarknet भाव, किसान प्रविष्टियाँ और संदर्भ डेटा।",
        lblMarketFilter: "फसल के अनुसार फ़िल्टर",
        refreshMarketBtn: "🔄 मंडी भाव रीफ्रेश करें",
        logMarketHeading: "स्थानीय मंडी भाव दर्ज करें",
        lblMarketCrop: "फसल",
        lblMarketName: "मंडी / बाजार का नाम",
        lblMarketMin: "न्यूनतम भाव (INR/qtl)",
        lblMarketModal: "मॉडल भाव (INR/qtl)",
        lblMarketMax: "अधिकतम भाव (INR/qtl)",
        saveMarketBtn: "स्थानीय भाव सहेजें",
        marketSavedOk: "स्थानीय मंडी भाव सहेजा गया।",
        marketAvgModal: "औसत मॉडल भाव",
        marketBestMarket: "सर्वोत्तम मंडी भाव",
        marketRecordCount: "मंडी रिकॉर्ड",
        marketCols: { crop: "फसल", market: "मंडी / बाजार", range: "न्यूनतम – अधिकतम", modal: "मॉडल भाव", date: "तिथि", source: "स्रोत" },
        marketSources: { agmarknet_live: "Agmarknet लाइव", farmer_entry: "किसान प्रविष्टि", sample_reference: "नमूना संदर्भ" },

        monitoringEyebrow: "प्रारंभिक फसल तनाव पहचान",
        monitoringTitle: "पत्ती छवि तनाव विश्लेषक",
        monitoringSubtitle: "HSV और Excess-Green ऑप्टिकल जांच के लिए फसल की पत्ती का फोटो अपलोड करें।",
        leafModelBadge: "CV ऑप्टिकल स्क्रीनिंग",
        lblLeafCrop: "फसल",
        lblLeafField: "खेत",
        lblLeafFile: "पत्ती फोटो अपलोड करें (PNG, JPG, WEBP)",
        scanLeafBtn: "🔬 पत्ती स्वास्थ्य विश्लेषण करें",
        scanningLeafBtn: "विश्लेषण हो रहा है...",
        leafResultEyebrow: "मापा गया पिक्सेल विश्लेषण",
        leafConditionDefault: "जांचने के लिए पत्ती का फोटो अपलोड करें",
        leafSeverityNotScanned: "स्कैन नहीं हुआ",
        leafRecHeading: "उपचार और रोकथाम मार्गदर्शन",
        leafDefaultRec: "पत्ती स्कैन करने के बाद पिक्सेल विश्लेषण और रोकथाम कदम यहाँ दिखेंगे।",
        leafLimitationsNote: "विधि: HSV और Excess Green (ExG) ऑप्टिकल पिक्सेल विश्लेषण (प्रशिक्षित न्यूरल नेटवर्क नहीं)।",
        leafHistoryHeading: "हालिया पत्ती तनाव स्कैन",
        leafHistoryEmpty: "अभी तक कोई पत्ती स्कैन दर्ज नहीं है।",
        leafScanComplete: "पत्ती तनाव जांच पूरी हुई और सहेजी गई।",
        leafBarHealthy: "स्वस्थ हरी पत्ती",
        leafBarYellow: "पीलापन (नाइट्रोजन कमी संकेत)",
        leafBarNecrotic: "गहरे/फफूंद धब्बे संकेत",
        leafBarPale: "हल्के/कीट क्षति पिक्सेल",

        recEyebrow: "निर्णय सहायता",
        recTitle: "खेत की सिफारिशें",
        recRuleNote: "दर्ज मिट्टी मानों, फसल मार्गदर्शन और लाइव मौसम पर आधारित पारदर्शी नियम-आधारित जांच।",
        recPlaceholder: "खेत विश्लेषण के बाद सिफारिशें दिखाई देंगी।",
        recCardTitles: {
            irrigation: "💧 सिंचाई मार्गदर्शन",
            soil: "🌱 मिट्टी की स्थिति",
            nutrients: "🧪 NPK पोषक तत्व स्थिति",
            weather_warning: "🌦️ मौसम चेतावनी",
            water_schedule: "🚿 सिंचाई अनुसूची"
        },
        recReasonLabel: "कारण",
        recMoistureLowMsg: "दर्ज मिट्टी की नमी कम है। सिंचाई का निर्णय लेने से पहले जड़ क्षेत्र की नमी जाँचें।",
        recMoistureLowReason: "नियम-आधारित जांच: दर्ज नमी मान 30% से कम है।",
        recMoistureHighMsg: "दर्ज मिट्टी की नमी अधिक है। जल निकासी की जाँच करें और अनावश्यक सिंचाई से बचें।",
        recMoistureHighReason: "नियम-आधारित जांच: दर्ज नमी मान 75% से अधिक है।",
        recMoistureOkMsg: "दर्ज मिट्टी की नमी प्रारंभिक जांच सीमा के भीतर है। निगरानी जारी रखें।",
        recMoistureOkReason: "नियम-आधारित जांच: दर्ज मान 30% और 75% के बीच है।",
        recSoilReason: "pH को वर्णनात्मक रूप से वर्गीकृत किया जाता है और कॉन्फ़िगर होने पर ही फसल मार्गदर्शन से तुलना की जाती है।",
        recNutrientReason: "कॉन्फ़िगर फसल मार्गदर्शन और pH रसायन के साथ तुलना।",
        recWeatherLiveReason: "दिए गए निर्देशांकों के लिए वर्तमान Open-Meteo पूर्वानुमान पर जांच।",
        recWeatherUnavailableMsg: "लाइव मौसम उपलब्ध नहीं है। इस विश्लेषण का उपयोग मौसम पूर्वानुमान के रूप में न करें।",
        recScheduleReason: "FAO-56 Kc, सिंचाई दक्षता और Open-Meteo ET0/बारिश पर आधारित।",

        scenarioEyebrow: "किसान निर्णय एक्सप्लोरर",
        scenarioTitle: "सिंचाई निर्णय परिदृश्य कैलकुलेटर",
        scenarioSubtitle: "अपनी दर्ज मिट्टी की नमी और Open-Meteo मौसम पूर्वानुमान का उपयोग करके निर्णयों की तुलना करें।",
        thScenarioDecision: "निर्णय",
        thScenarioConsideration: "अपेक्षित विचार",
        thScenarioContext: "वर्तमान खेत और मौसम संदर्भ",
        scenarioOptions: {
            irrigate_today: { title: "आज सिंचाई करें", consideration: "मिट्टी की नमी में सुधार हो सकता है" },
            wait_for_rain: { title: "बारिश का इंतज़ार करें", consideration: "बारिश होने पर अनावश्यक सिंचाई से बचा जा सकता है" },
            check_tomorrow: { title: "कल जाँच करें", consideration: "जब वर्तमान स्थितियाँ अनिश्चित हों तब उपयोगी" }
        },
        scenarioCtxIrrigateLow: (m) => `दर्ज नमी ${m}% है (30% सीमा से कम)। तुरंत बारिश न होने पर सिंचाई से नमी सुधर सकती है।`,
        scenarioCtxIrrigateHigh: (m) => `दर्ज नमी ${m}% है (75% सीमा से अधिक)। आज अतिरिक्त पानी देने से जलभराव हो सकता है।`,
        scenarioCtxIrrigateOk: (m) => `दर्ज नमी ${m}% है (30%–75% सीमा के भीतर)। खेत सूखा न दिखने पर भारी सिंचाई आवश्यक नहीं हो सकती।`,
        scenarioCtxIrrigateNoSoil: "आज की सिंचाई की उपयुक्तता देखने के लिए मिट्टी की नमी दर्ज करें।",
        scenarioCtxWaitHighRain: (prob, mm) => `Open-Meteo में ${prob ?? "--"}% बारिश संभावना और ${mm ?? "--"} mm बारिश है — इंतज़ार करने से पानी बच सकता है।`,
        scenarioCtxWaitLowRain: (prob, mm) => `Open-Meteo में ${prob ?? "--"}% बारिश संभावना और ${mm ?? "--"} mm बारिश है — जल्द बारिश की संभावना कम हो सकती है।`,
        scenarioCtxWaitNoWeather: "लाइव Open-Meteo पूर्वानुमान अभी लोड नहीं हुआ है।",
        scenarioCtxCheckWeather: (maxT, prob) => `कल ${maxT !== null && maxT !== undefined ? `${maxT}°C अधिकतम तापमान` : "खेत की नमी"} और ${prob !== null && prob !== undefined ? `${prob}% बारिश संभावना` : "स्थानीय मौसम"} देखकर निर्णय लेने में उपयोगी।`,
        scenarioCtxCheckNoData: "कल की मिट्टी और मौसम स्थितियों की तुलना के लिए माप और निर्देशांक दर्ज करें।",

        voiceTitle: "आवाज़ सहायक",
        voiceSubtitle: "अपनी चुनी हुई भाषा में अपनी नवीनतम कृषि सिफारिशें सुनें।",
        voiceNeedAnalysis: "आवाज़ सहायक को सक्षम करने के लिए विश्लेषण या पत्ती स्कैन पूरा करें।",
        voiceReady: "ऑडियो सारांश तैयार है। सुनने के लिए बटन दबाएँ।",
        listenBtn: "🔊 हिन्दी में सुनें",
        listenFallbackBtn: "🔊 अंग्रेज़ी में सुनें (वैकल्पिक)",
        stopVoiceBtn: "⏹ रोकें",
        voiceUnsupported: "यह ब्राउज़र स्पीच सिंथेसिस का समर्थन नहीं करता।",
        voiceNoNativeVoice: (langName) =>
            `इस ब्राउज़र या डिवाइस पर ${langName} आवाज़ उपलब्ध नहीं है। हम ${langName} पाठ को अंग्रेज़ी आवाज़ से नहीं पढ़ेंगे। आप नीचे दिए गए अंग्रेज़ी वैकल्पिक ऑडियो बटन का उपयोग कर सकते हैं।`,
        voiceNoEnglishVoice: "इस डिवाइस या ब्राउज़र पर अंग्रेज़ी आवाज़ उपलब्ध नहीं है।",
        voiceSpeaking: (langName) => `${langName} में सिफारिशें पढ़ी जा रही हैं...`,
        voiceDone: "ऑडियो प्लेबैक समाप्त हो गया।",
        voiceStopped: "ऑडियो प्लेबैक रोक दिया गया।",
        voiceError: "स्पीच प्लेबैक विफल रहा।",
        langDisplayName: "हिन्दी",

        heroPhotoTitle: "मिट्टी की जाँच करें, पानी बचाएँ और फसल स्वास्थ्य की रक्षा करें",
        heroPhotoSubtitle: "ड्रिप सिंचाई दक्षता, फसल-विशिष्ट NPK सीमाएँ, मंडी भाव और पत्ती स्वास्थ्य जाँच हिन्दी, कन्नड़ या अंग्रेज़ी में देखें।",
        lblCropVisualPick: "फोटो से फसल चुनें:",
        lblLeafSamples: "या जाँच करने के लिए नीचे नमूना पत्ती फोटो पर क्लिक करें:",
        leafSampleHealthy: "स्वस्थ पत्ती",
        leafSampleChlorosis: "पीलापन (कम N)",
        leafSampleBlight: "फफूँद धब्बा पत्ती",

        alertsEyebrow: "चेतावनियाँ और अलर्ट",
        alertsTitle: "किसान चेतावनियाँ और अलर्ट",
        alertsSubtitle: "अधिक सिंचाई, मिट्टी की नमी, उर्वरक, रोग, कीट और मौसम अलर्ट सीधे वेबसाइट पर दिखाई देते हैं।",
        testAlertBtn: "🚨 टेस्ट सिंचाई अलर्ट",
        markAllReadBtn: "✓ सभी पढ़े हुए चिह्नित करें",
        alertsEmpty: "अभी कोई चेतावनी नहीं है।",
        alertFeedHeading: "कृषि चेतावनियाँ",
        lblAlertTypeFilter: "अलर्ट प्रकार फ़िल्टर",
        btnViewDetails: "विवरण देखें",
        btnMarkRead: "पढ़ा हुआ चिह्नित करें",
        btnResolve: "हल करें",

        historyEyebrow: "सहेजे गए रिकॉर्ड",
        historyTitle: "विश्लेषण इतिहास",
        historyBtn: "इतिहास लोड करें",
        historyLoading: "सहेजा गया विश्लेषण इतिहास लोड हो रहा है...",
        historyEmpty: "अभी तक कोई विश्लेषण रिकॉर्ड नहीं मिला।",
        historyCols: { timestamp: "समय", crop: "फसल", moisture: "नमी", ph: "pH", npk: "N / P / K", status: "स्रोत" },

        feedbackEyebrow: "किसान अनुभव",
        feedbackTitle: "किसान प्रतिक्रिया",
        lblHelpful: "क्या सिफारिशें उपयोगी थीं?",
        lblCompleted: "क्या आपने सुझाया गया कार्य पूरा किया?",
        optYes: "हाँ",
        optNo: "नहीं",
        lblComments: "टिप्पणियाँ",
        phComments: "अपनी प्रतिक्रिया साझा करें",
        submitFeedbackBtn: "प्रतिक्रिया सबमिट करें",
        feedbackSuccess: "धन्यवाद! आपकी प्रतिक्रिया सहेजी गई है।",
        footerText: "FarmPulse AI · स्मार्ट कृषि प्रबंधन प्रणाली"
    }
};

function t() {
    return T[currentLang] || T.en;
}

function setText(id, value) {
    const element = document.getElementById(id);
    if (element) {
        element.textContent = value ?? "--";
    }
}

function setPlaceholder(id, value) {
    const element = document.getElementById(id);
    if (element && value !== undefined) {
        element.placeholder = value;
    }
}

function showMessage(id, message, isError = false, translationKey = null) {
    const element = document.getElementById(id);
    if (!element) return;
    element.textContent = message;
    element.style.color = isError ? "#b42318" : "#227248";
    if (id !== "voiceMessage") {
        statusMessageState[id] = translationKey ? { key: translationKey, isError } : null;
    }
}

function refreshStatusMessages() {
    const dict = t();
    Object.entries(statusMessageState).forEach(([id, state]) => {
        if (!state || !state.key) return;
        const msg = dict[state.key];
        if (typeof msg === "string") {
            showMessage(id, msg, state.isError, state.key);
        }
    });
}

async function apiRequest(path, options = {}) {
    let response;
    const isFormData = options.body instanceof FormData;
    try {
        response = await fetch(`${API_BASE_URL}${path}`, {
            ...options,
            headers: {
                ...(options.body && !isFormData ? { "Content-Type": "application/json" } : {}),
                ...(options.headers || {})
            }
        });
    } catch {
        backendStatusState = "unavailable";
        renderBackendStatus();
        throw new Error(t().errBackendUnreachable);
    }

    let data = {};
    try {
        data = await response.json();
    } catch {
        if (!response.ok) {
            throw new Error(t().errRequestFailed);
        }
        return {};
    }

    if (!response.ok) {
        throw new Error(data.error || t().errRequestFailed);
    }

    return data;
}

// ---------------- SOIL & FORM ----------------

function getFormData() {
    const latRaw = document.getElementById("latitude")?.value?.trim() || "";
    const lonRaw = document.getElementById("longitude")?.value?.trim() || "";

    return {
        field_name: document.getElementById("analysisFieldSelect")?.value || "Main Field",
        data_source: analysisDataSource,
        crop: document.getElementById("crop")?.value || "",
        moisture: Number(document.getElementById("moisture")?.value),
        ph: Number(document.getElementById("ph")?.value),
        nitrogen: Number(document.getElementById("nitrogen")?.value),
        phosphorus: Number(document.getElementById("phosphorus")?.value),
        potassium: Number(document.getElementById("potassium")?.value),
        latitude: latRaw !== "" ? latRaw : null,
        longitude: lonRaw !== "" ? lonRaw : null
    };
}

function validateForm(data) {
    const dict = t();
    if (!data.crop) return dict.errSelectCrop;
    if (!Number.isFinite(data.moisture) || data.moisture < 0 || data.moisture > 100) return dict.errMoisture;
    if (!Number.isFinite(data.ph) || data.ph < 0 || data.ph > 14) return dict.errPh;

    const nutrientNames = {
        nitrogen: dict.lblNitrogenTitle,
        phosphorus: dict.lblPhosphorusTitle,
        potassium: dict.lblPotassiumTitle
    };
    for (const key of ["nitrogen", "phosphorus", "potassium"]) {
        if (!Number.isFinite(data[key]) || data[key] < 0) {
            return `${nutrientNames[key]} ${dict.errNutrient}`;
        }
    }

    const hasLat = data.latitude !== null;
    const hasLon = data.longitude !== null;
    if (hasLat !== hasLon) return dict.errBothCoords;

    if (hasLat) {
        const lat = Number(data.latitude);
        const lon = Number(data.longitude);
        if (!Number.isFinite(lat) || lat < -90 || lat > 90) return dict.errLatitude;
        if (!Number.isFinite(lon) || lon < -180 || lon > 180) return dict.errLongitude;
        data.latitude = lat;
        data.longitude = lon;
    }

    return null;
}

function formatValue(value, suffix = "") {
    return value === null || value === undefined ? t().unavailable : `${value}${suffix}`;
}

function statusClass(status) {
    if (status === "Low") return "low";
    if (status === "High") return "high";
    if (status === "Within range") return "ok";
    return "";
}

function translateStatus(status) {
    if (!status) return t().notChecked;
    return t().statusMap[status] || status;
}

function translatePhCondition(condition) {
    if (!condition) return t().unavailable;
    return t().phConditionMap[condition] || condition;
}

function translateNutrientMessage(result) {
    const dict = t();
    if (!result || !result.status || result.status === "Not configured") {
        return dict.nutrientRangeNotConfigured;
    }
    const unitPart = result.unit ? ` ${result.unit}` : "";
    const rangeText = `(${result.min}–${result.max}${unitPart})`;
    if (result.status === "Low") return `${dict.nutrientBelowRange} ${rangeText}.`;
    if (result.status === "High") return `${dict.nutrientAboveRange} ${rangeText}.`;
    if (result.status === "Within range") return `${dict.nutrientWithinRange} ${rangeText}.`;
    return result.message || dict.nutrientDefaultMsg;
}

function updatePill(id, rawStatus) {
    const element = document.getElementById(id);
    if (!element) return;
    element.textContent = translateStatus(rawStatus);
    element.className = `status-pill ${statusClass(rawStatus)}`;
}

function displaySoil(soil, fertilizerGuidance = null) {
    const dict = t();
    if (!soil) return;

    const phConditionText = translatePhCondition(soil.ph_condition);
    const phStatusRaw = soil.ph_guidance?.status || "Not configured";
    const phStatusText = translateStatus(phStatusRaw);
    const isUnconfigured = phStatusRaw === "Not configured";

    setText("soilPHValue", soil.ph_value);
    const phCondEl = document.getElementById("soilPHCondition");
    if (phCondEl) {
        phCondEl.textContent = phConditionText;
        phCondEl.className = "status-pill ok";
    }
    setText("soilPHMessage", dict.soilMsgTemplate(phConditionText, soil.ph_value, phStatusText, isUnconfigured));
    setText("soilPHGuidance", `${dict.soilPhComparisonPrefix}: ${phStatusText}`);

    const nutrients = soil.nutrients || {};
    for (const key of ["nitrogen", "phosphorus", "potassium"]) {
        const result = nutrients[key] || {};
        updatePill(`${key}Status`, result.status);
        setText(`${key}Message`, translateNutrientMessage(result));
    }

    const rawSource = soil.nutrient_guidance_source || DEFAULT_UNCONFIGURED_SOURCE;
    const displaySource = rawSource === DEFAULT_UNCONFIGURED_SOURCE ? dict.unconfiguredSourceText : rawSource;
    setText("guidanceSource", `${dict.guidanceSourceLabel}: ${displaySource}`);

    const fertList = document.getElementById("fertilizerNotes");
    if (fertList) {
        fertList.replaceChildren();
        const notes = fertilizerGuidance?.notes?.length ? fertilizerGuidance.notes : [dict.fertilizerDefault];
        notes.forEach(note => {
            const li = document.createElement("li");
            li.textContent = note;
            fertList.appendChild(li);
        });
    }
}

// ---------------- WEATHER & CHARTS ----------------

function renderForecastCards(weatherTrends) {
    const dict = t();
    const container = document.getElementById("forecastCards");
    const emptyEl = document.getElementById("weatherChartEmpty");
    if (!container) return;

    container.replaceChildren();
    if (!Array.isArray(weatherTrends) || !weatherTrends.length) {
        if (emptyEl) emptyEl.hidden = false;
        return;
    }
    if (emptyEl) emptyEl.hidden = true;

    weatherTrends.forEach(item => {
        const card = document.createElement("article");
        card.className = "forecast-card";

        const dateEl = document.createElement("h4");
        dateEl.textContent = item.date || "--";

        const rainEl = document.createElement("p");
        rainEl.textContent = `${dict.forecastRainLabel}: ${formatValue(item.rainfall, " mm")}`;

        const probEl = document.createElement("p");
        probEl.textContent = `${dict.forecastProbLabel}: ${formatValue(item.probability, "%")}`;

        card.append(dateEl, rainEl, probEl);

        if (item.min_temp !== undefined || item.max_temp !== undefined) {
            const tempEl = document.createElement("p");
            tempEl.textContent = `${dict.forecastTempLabel}: ${item.min_temp ?? "--"}°C – ${item.max_temp ?? "--"}°C`;
            card.appendChild(tempEl);
        }
        container.appendChild(card);
    });
}

function displayWeather(weather) {
    const dict = t();
    if (!weather) return;

    latestWeather = weather;
    setText("weatherTemp", formatValue(weather.temperature, " °C"));
    setText("weatherRain", formatValue(weather.rain_probability, "%"));
    setText("weatherRainfall", formatValue(weather.expected_rainfall, " mm"));
    setText("weatherMaxTemp", formatValue(weather.maximum_temperature, " °C"));
    setText("weatherEt0", formatValue(weather.et0_mm, " mm/day"));
    setText("dashRain", formatValue(weather.rain_probability, "%"));
    setText("weatherProvider", weather.available ? dict.providerLive : dict.providerUnavailable);

    let statusText = dict.weatherStatusUnavailable;
    if (weather.status_code === "live" || weather.available) {
        statusText = dict.weatherStatusLive;
    } else if (weather.status_code === "no_coordinates") {
        statusText = dict.weatherStatusNoCoords;
    }
    setText("weatherStatus", statusText);

    const warningList = document.getElementById("weatherWarnings");
    if (warningList) {
        warningList.replaceChildren();
        const codes = Array.isArray(weather.warning_codes) ? weather.warning_codes : null;
        const warnings = codes && codes.length
            ? codes.map(code => dict.weatherWarnCodes[code] || code)
            : (weather.warnings || [dict.weatherDefaultWarning]);

        warnings.forEach(message => {
            const li = document.createElement("li");
            li.textContent = message;
            warningList.appendChild(li);
        });
    }
}

function updateRainChart(weatherTrends) {
    latestWeatherTrends = Array.isArray(weatherTrends) ? weatherTrends : [];
    renderForecastCards(latestWeatherTrends);

    if (rainChart) {
        rainChart.destroy();
        rainChart = null;
    }
    if (!latestWeatherTrends.length) return;

    const canvas = document.getElementById("rainChart");
    if (!canvas || typeof Chart === "undefined") return;
    const dict = t();

    rainChart = new Chart(canvas, {
        type: "bar",
        data: {
            labels: latestWeatherTrends.map(item => item.date),
            datasets: [
                {
                    label: dict.chartRainfallLabel,
                    data: latestWeatherTrends.map(item => item.rainfall),
                    yAxisID: "rain",
                    backgroundColor: "rgba(34, 114, 72, 0.72)",
                    borderColor: "#164b34",
                    borderWidth: 1,
                    borderRadius: 6
                },
                {
                    label: dict.chartProbLabel,
                    data: latestWeatherTrends.map(item => item.probability),
                    type: "line",
                    yAxisID: "probability",
                    borderColor: "#d97706",
                    backgroundColor: "rgba(217, 119, 6, 0.15)",
                    tension: 0.3,
                    borderWidth: 2.5,
                    pointRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: "index", intersect: false },
            scales: {
                rain: { beginAtZero: true, position: "left", title: { display: true, text: dict.chartRainAxis } },
                probability: { beginAtZero: true, max: 100, position: "right", title: { display: true, text: dict.chartProbAxis }, grid: { drawOnChartArea: false } }
            }
        }
    });
}

function updateMoistureTrendChart(trends) {
    latestMoistureTrends = Array.isArray(trends) ? trends : [];
    const emptyEl = document.getElementById("moistureTrendEmpty");

    if (moistureTrendChart) {
        moistureTrendChart.destroy();
        moistureTrendChart = null;
    }
    if (!latestMoistureTrends.length) {
        if (emptyEl) emptyEl.hidden = false;
        return;
    }
    if (emptyEl) emptyEl.hidden = true;

    const canvas = document.getElementById("moistureTrendChart");
    if (!canvas || typeof Chart === "undefined") return;
    const dict = t();

    moistureTrendChart = new Chart(canvas, {
        type: "line",
        data: {
            labels: latestMoistureTrends.map(item => item.date),
            datasets: [
                {
                    label: dict.trendMoistureLabel,
                    data: latestMoistureTrends.map(item => item.moisture),
                    yAxisID: "moisture",
                    borderColor: "#227248",
                    backgroundColor: "rgba(34, 114, 72, 0.14)",
                    fill: true,
                    tension: 0.3,
                    borderWidth: 2.5
                },
                {
                    label: dict.trendPhLabel,
                    data: latestMoistureTrends.map(item => item.ph ?? null),
                    yAxisID: "ph",
                    borderColor: "#c97a16",
                    tension: 0.3,
                    borderWidth: 2
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: "index", intersect: false },
            scales: {
                moisture: { beginAtZero: true, max: 100, position: "left" },
                ph: { min: 0, max: 14, position: "right", grid: { drawOnChartArea: false } }
            }
        }
    });
}

// ---------------- RECOMMENDATIONS & SCENARIO CALCULATOR ----------------

function getRecommendationText(item) {
    if (typeof item === "string") return item;
    return item?.message || t().recPlaceholder;
}

function getLocalizedRecommendationItem(key, item, analysis) {
    const dict = t();
    const soil = analysis?.soil;
    const weather = analysis?.weather;

    if (key === "irrigation") {
        const band = analysis?.recommendations?.moisture_band;
        if (band === "low" || item?.code === "moisture_low") {
            return { message: dict.recMoistureLowMsg, reason: dict.recMoistureLowReason };
        }
        if (band === "high" || item?.code === "moisture_high") {
            return { message: dict.recMoistureHighMsg, reason: dict.recMoistureHighReason };
        }
        return { message: dict.recMoistureOkMsg, reason: dict.recMoistureOkReason };
    }

    if (key === "soil") {
        const phCond = translatePhCondition(soil?.ph_condition);
        const phStat = translateStatus(soil?.ph_guidance?.status || "Not configured");
        const unconf = (soil?.ph_guidance?.status || "Not configured") === "Not configured";
        return {
            message: soil ? dict.soilMsgTemplate(phCond, soil.ph_value, phStat, unconf) : getRecommendationText(item),
            reason: dict.recSoilReason
        };
    }

    if (key === "nutrients") {
        const nutrients = soil?.nutrients || {};
        const names = {
            nitrogen: dict.lblNitrogenTitle,
            phosphorus: dict.lblPhosphorusTitle,
            potassium: dict.lblPotassiumTitle
        };
        const lines = ["nitrogen", "phosphorus", "potassium"].map(nk => {
            const res = nutrients[nk] || {};
            return `${names[nk]}: ${translateStatus(res.status)} — ${translateNutrientMessage(res)}`;
        });
        return { message: lines.join(" "), reason: dict.recNutrientReason };
    }

    if (key === "weather_warning") {
        if (weather?.available) {
            const codes = Array.isArray(weather.warning_codes) ? weather.warning_codes : ["none"];
            return {
                message: codes.map(c => dict.weatherWarnCodes[c] || c).join(" "),
                reason: dict.recWeatherLiveReason
            };
        }
        const reasonKey = weather?.status_code === "no_coordinates"
            ? dict.weatherStatusNoCoords
            : dict.weatherStatusUnavailable;
        return { message: dict.recWeatherUnavailableMsg, reason: reasonKey };
    }

    if (key === "water_schedule") {
        return {
            message: analysis?.irrigation_plan?.schedule_summary || getRecommendationText(item),
            reason: dict.recScheduleReason
        };
    }

    return { message: getRecommendationText(item), reason: item?.reason || "" };
}

function displayRecommendations(recommendations, analysis = latestAnalysis) {
    const dict = t();
    const container = document.getElementById("recommendationCards");
    if (!container) return;
    container.replaceChildren();

    Object.entries(dict.recCardTitles).forEach(([key, title]) => {
        const rawItem = recommendations?.[key] || {};
        const localized = getLocalizedRecommendationItem(key, rawItem, analysis);

        const card = document.createElement("article");
        card.className = "recommendation-card";

        const heading = document.createElement("h3");
        heading.textContent = title;

        const message = document.createElement("p");
        message.textContent = localized.message;

        const reason = document.createElement("p");
        reason.className = "reason";
        reason.textContent = localized.reason ? `${dict.recReasonLabel}: ${localized.reason}` : "";

        card.append(heading, message, reason);
        container.appendChild(card);
    });
}

// ---------------- TRAINED ML CROP PREDICTOR ----------------

function renderMlInfo(info) {
    latestMlInfo = info;
    if (!info || !info.ready) return;

    const testPct = (info.test_accuracy * 100).toFixed(2);
    const cvPct = (info.cv_5fold_accuracy * 100).toFixed(2);
    setText("mlAccuracyPill", `Test Acc: ${testPct}%`);
    setText("mlMetaSummary", `${info.model_type} · ${info.total_rows} rows · ${info.num_classes} crops · 5-fold CV: ${cvPct}%`);

    const impBox = document.getElementById("mlImportancesBox");
    if (impBox && info.feature_importances) {
        impBox.replaceChildren();
        Object.entries(info.feature_importances).forEach(([feat, val]) => {
            const chip = document.createElement("span");
            chip.className = "field-chip";
            chip.textContent = `${feat}: ${(Number(val) * 100).toFixed(1)}%`;
            impBox.appendChild(chip);
        });
    }
}

async function loadMlInfo() {
    try {
        const info = await apiRequest("/api/ml/info");
        renderMlInfo(info);
    } catch {
        // Non-blocking
    }
}

function renderMlPrediction(pred) {
    latestMlPrediction = pred;
    const dict = t();
    const barsWrap = document.getElementById("mlProbBars");

    if (!pred || !pred.ready) {
        setText("mlTopCropTitle", dict.mlTopCropDefault);
        if (pred?.message) setText("mlSelectedNote", pred.message);
        if (barsWrap) barsWrap.replaceChildren();
        return;
    }

    const top = pred.top_predictions || [];
    if (top.length) {
        setText("mlTopCropTitle", `Top ML Match: ${top[0].display_name} (${top[0].probability_pct}%)`);
    }
    setText("mlAccuracyPill", `Test Acc: ${pred.test_accuracy_pct}%`);
    setText(
        "mlMetaSummary",
        `${pred.model_type} · ${pred.dataset_rows} rows · ${pred.num_classes} crops · 5-fold CV: ${pred.cv_accuracy_pct}%`
    );

    if (barsWrap) {
        barsWrap.replaceChildren();
        top.forEach(item => {
            const row = document.createElement("div");
            row.className = "leaf-bar-row";
            const head = document.createElement("div");
            head.className = "leaf-bar-label";
            const l = document.createElement("span");
            l.textContent = item.display_name;
            const v = document.createElement("span");
            v.textContent = `${item.probability_pct}%`;
            head.append(l, v);

            const track = document.createElement("div");
            track.className = "leaf-bar-track";
            const fill = document.createElement("div");
            fill.className = "leaf-bar-fill green";
            fill.style.width = `${Math.min(100, Math.max(0, Number(item.probability_pct) || 0))}%`;
            track.appendChild(fill);

            row.append(head, track);
            barsWrap.appendChild(row);
        });
    }

    const sel = pred.selected_crop_check;
    const notes = [];
    if (sel) {
        if (sel.in_dataset) {
            notes.push(`Your selected crop (${sel.selected_crop}) suitability score: ${sel.probability_pct}% (Rank #${sel.rank} of ${pred.num_classes}).`);
        } else if (sel.note) {
            notes.push(sel.note);
        }
    }
    if (pred.rainfall_source) notes.push(`Rainfall input: ${pred.rainfall_source}.`);
    setText("mlSelectedNote", notes.join(" "));
}

function displayAnalysis(data) {
    latestAnalysis = data;
    const dict = t();

    setText("selectedCrop", data.crop || "--");
    setText("dashMoisture", `${data.input?.moisture ?? "--"}%`);
    setText("dashPH", data.soil?.ph_value ?? "--");
    setText("dashPHCondition", translatePhCondition(data.soil?.ph_condition));

    const localizedIrrigation = getLocalizedRecommendationItem(
        "irrigation",
        data.recommendations?.irrigation,
        data
    );
    setText("latestRecommendation", localizedIrrigation.message);
    setText("lastUpdated", `${dict.updatedPrefix}: ${data.created_at || "--"}`);

    if (data.irrigation_plan) {
        setText("waterRecommendedNow", `${Number(data.irrigation_plan.recommended_liters).toLocaleString()} L`);
        setText("waterScheduleText", data.irrigation_plan.schedule_summary);
    }

    displaySoil(data.soil, data.fertilizer_guidance);
    displayWeather(data.weather);
    displayRecommendations(data.recommendations, data);
    renderScenarioCalculator();
    updateRainChart(data.weather_trends);
    if (Array.isArray(data.trends)) {
        updateMoistureTrendChart(data.trends);
    }

    if (data.input) {
        if (document.getElementById("mlN")) document.getElementById("mlN").value = data.input.nitrogen;
        if (document.getElementById("mlP")) document.getElementById("mlP").value = data.input.phosphorus;
        if (document.getElementById("mlK")) document.getElementById("mlK").value = data.input.potassium;
        if (document.getElementById("mlPh")) document.getElementById("mlPh").value = data.input.ph;
    }
    if (data.weather?.available) {
        if (data.weather.temperature !== null && document.getElementById("mlTemp")) document.getElementById("mlTemp").value = data.weather.temperature;
        if (data.weather.humidity !== null && document.getElementById("mlHum")) document.getElementById("mlHum").value = data.weather.humidity;
    }
    if (data.ml_crop_prediction) {
        if (data.ml_crop_prediction.input_features?.rainfall !== undefined && document.getElementById("mlRain")) {
            document.getElementById("mlRain").value = data.ml_crop_prediction.input_features.rainfall;
        }
        renderMlPrediction(data.ml_crop_prediction);
    }

    updateVoicePanelAvailability();
}

function getCurrentMoistureInput() {
    const raw = document.getElementById("moisture")?.value?.trim();
    if (raw !== undefined && raw !== "") {
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 100) return parsed;
    }
    const fromAnalysis = latestAnalysis?.input?.moisture;
    return Number.isFinite(Number(fromAnalysis)) ? Number(fromAnalysis) : null;
}

function buildScenarioRows() {
    const dict = t();
    const moisture = getCurrentMoistureInput();
    const weather = latestWeather || latestAnalysis?.weather || null;
    const hasWeather = Boolean(weather && weather.available);

    let irrigateContext = dict.scenarioCtxIrrigateNoSoil;
    if (moisture !== null) {
        if (moisture < 30) irrigateContext = dict.scenarioCtxIrrigateLow(moisture);
        else if (moisture > 75) irrigateContext = dict.scenarioCtxIrrigateHigh(moisture);
        else irrigateContext = dict.scenarioCtxIrrigateOk(moisture);
    }

    let waitContext = dict.scenarioCtxWaitNoWeather;
    if (hasWeather) {
        const prob = weather.rain_probability;
        const mm = weather.expected_rainfall;
        waitContext = ((prob !== null && prob >= 50) || (mm !== null && mm >= 5))
            ? dict.scenarioCtxWaitHighRain(prob, mm)
            : dict.scenarioCtxWaitLowRain(prob, mm);
    }

    let checkContext = dict.scenarioCtxCheckNoData;
    if (hasWeather || moisture !== null) {
        checkContext = dict.scenarioCtxCheckWeather(
            hasWeather ? weather.maximum_temperature : null,
            hasWeather ? weather.rain_probability : null
        );
    }

    return [
        { key: "irrigate_today", title: dict.scenarioOptions.irrigate_today.title, consideration: dict.scenarioOptions.irrigate_today.consideration, context: irrigateContext },
        { key: "wait_for_rain", title: dict.scenarioOptions.wait_for_rain.title, consideration: dict.scenarioOptions.wait_for_rain.consideration, context: waitContext },
        { key: "check_tomorrow", title: dict.scenarioOptions.check_tomorrow.title, consideration: dict.scenarioOptions.check_tomorrow.consideration, context: checkContext }
    ];
}

function renderScenarioCalculator() {
    const dict = t();
    const rows = buildScenarioRows();

    setText("scenarioEyebrow", dict.scenarioEyebrow);
    setText("scenarioTitle", dict.scenarioTitle);
    setText("scenarioSubtitle", dict.scenarioSubtitle);
    setText("thScenarioDecision", dict.thScenarioDecision);
    setText("thScenarioConsideration", dict.thScenarioConsideration);
    setText("thScenarioContext", dict.thScenarioContext);

    setText("btnScenarioIrrigate", dict.scenarioOptions.irrigate_today.title);
    setText("btnScenarioWait", dict.scenarioOptions.wait_for_rain.title);
    setText("btnScenarioCheck", dict.scenarioOptions.check_tomorrow.title);

    document.querySelectorAll("#scenarioButtons .scenario-btn").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.scenario === selectedScenario);
    });

    const selected = rows.find(r => r.key === selectedScenario) || rows[0];
    setText("scenarioSelectedDecision", selected.title);
    setText("scenarioSelectedConsideration", selected.consideration);
    setText("scenarioSelectedContext", selected.context);

    const tbody = document.getElementById("scenarioTableBody");
    if (!tbody) return;
    tbody.replaceChildren();

    rows.forEach(item => {
        const tr = document.createElement("tr");
        if (item.key === selectedScenario) tr.className = "active-row";
        tr.addEventListener("click", () => {
            selectedScenario = item.key;
            renderScenarioCalculator();
        });

        const tdTitle = document.createElement("td");
        const strong = document.createElement("strong");
        strong.textContent = item.title;
        tdTitle.appendChild(strong);

        const tdCons = document.createElement("td");
        tdCons.textContent = item.consideration;

        const tdCtx = document.createElement("td");
        tdCtx.textContent = item.context;

        tr.append(tdTitle, tdCons, tdCtx);
        tbody.appendChild(tr);
    });
}

// ---------------- WATER & FIELDS ----------------

function renderFields(fields) {
    latestFields = Array.isArray(fields) ? fields : [];
    const selectors = ["analysisFieldSelect", "waterFieldSelect", "leafFieldSelect"];

    selectors.forEach(selId => {
        const sel = document.getElementById(selId);
        if (!sel) return;
        const prev = sel.value;
        sel.replaceChildren();
        if (!latestFields.length) {
            const opt = document.createElement("option");
            opt.value = "Main Field";
            opt.textContent = "Main Field";
            sel.appendChild(opt);
            return;
        }
        latestFields.forEach(f => {
            const opt = document.createElement("option");
            opt.value = f.name;
            opt.textContent = `${f.name} (${f.crop} · ${f.area_acres} ac)`;
            sel.appendChild(opt);
        });
        if (prev && latestFields.some(f => f.name === prev)) {
            sel.value = prev;
        }
    });

    const chips = document.getElementById("fieldsList");
    if (chips) {
        chips.replaceChildren();
        latestFields.forEach(f => {
            const chip = document.createElement("span");
            chip.className = "field-chip";
            chip.textContent = `🌾 ${f.name} · ${f.crop} · ${f.area_acres} ac · ${f.irrigation_method}`;
            chips.appendChild(chip);
        });
    }
}

async function loadFields() {
    try {
        const data = await apiRequest("/api/fields");
        renderFields(data.fields || []);
    } catch {
        // Non-blocking
    }
}

function renderWaterSection(data) {
    latestWaterData = data;
    const dict = t();
    const summary = data?.summary || {};
    const logs = data?.logs || [];

    const appliedTxt = `${Number(summary.total_applied_liters || 0).toLocaleString()} L`;
    const savedTxt = `${Number(summary.total_saved_liters || 0).toLocaleString()} L`;

    setText("waterTotalApplied", appliedTxt);
    setText("waterTotalSaved", savedTxt);
    setText("dashWaterSaved", savedTxt);
    setText("waterSavingsPct", `${summary.savings_pct || 0}% ${dict.subWaterSavingsPct}`);
    setText("waterOverCount", String(summary.over_irrigation_count || 0));

    const emptyEl = document.getElementById("waterChartEmpty");
    if (waterChart) {
        waterChart.destroy();
        waterChart = null;
    }

    const tableWrap = document.getElementById("waterLogsTable");
    if (tableWrap) tableWrap.replaceChildren();

    if (!logs.length) {
        if (emptyEl) emptyEl.hidden = false;
        return;
    }
    if (emptyEl) emptyEl.hidden = true;

    const chartLogs = [...logs].slice(0, 8).reverse();
    const canvas = document.getElementById("waterChart");
    if (canvas && typeof Chart !== "undefined") {
        waterChart = new Chart(canvas, {
            type: "bar",
            data: {
                labels: chartLogs.map(l => `${l.field_name} (${l.created_at.slice(5, 10)})`),
                datasets: [
                    {
                        label: dict.waterChartAppliedLabel,
                        data: chartLogs.map(l => l.water_applied_liters),
                        backgroundColor: chartLogs.map(l => l.over_irrigation ? "rgba(180, 35, 24, 0.72)" : "rgba(34, 114, 72, 0.78)"),
                        borderRadius: 6
                    },
                    {
                        label: dict.waterChartBaselineLabel,
                        data: chartLogs.map(l => l.baseline_liters),
                        backgroundColor: "rgba(160, 178, 165, 0.55)",
                        borderRadius: 6
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: { y: { beginAtZero: true } }
            }
        });
    }

    if (tableWrap) {
        const table = document.createElement("table");
        table.className = "data-table";
        const thead = document.createElement("thead");
        const hr = document.createElement("tr");
        [dict.waterCols.field, dict.waterCols.crop, dict.waterCols.method, dict.waterCols.applied, dict.waterCols.saved, dict.waterCols.status].forEach(col => {
            const th = document.createElement("th");
            th.textContent = col;
            hr.appendChild(th);
        });
        thead.appendChild(hr);

        const tbody = document.createElement("tbody");
        logs.slice(0, 10).forEach(log => {
            const tr = document.createElement("tr");
            const cells = [
                log.field_name,
                log.crop,
                log.irrigation_method,
                `${Number(log.water_applied_liters).toLocaleString()} L`,
                `${Number(log.water_saved_liters).toLocaleString()} L`
            ];
            cells.forEach(val => {
                const td = document.createElement("td");
                td.textContent = val;
                tr.appendChild(td);
            });
            const tdStat = document.createElement("td");
            const pill = document.createElement("span");
            pill.className = `status-pill ${log.over_irrigation ? "high" : "ok"}`;
            pill.textContent = log.over_irrigation ? dict.waterStatusOver : dict.waterStatusOk;
            tdStat.appendChild(pill);
            tr.appendChild(tdStat);
            tbody.appendChild(tr);
        });
        table.append(thead, tbody);
        tableWrap.appendChild(table);
    }
}

async function loadWaterLogs() {
    try {
        const data = await apiRequest("/api/water/logs");
        renderWaterSection(data);
    } catch {
        // Non-blocking
    }
}

// ---------------- MANDI MARKET ----------------

function renderMarket(data) {
    latestMarketData = data;
    const dict = t();
    if (!data) return;

    const badgeText = dict.marketSources[data.source_mode] || data.source_mode;
    setText("marketSourceBadge", badgeText);
    setText("marketStatusNote", data.status_note || "");

    const summaryBox = document.getElementById("marketSummaryBox");
    if (summaryBox) {
        summaryBox.replaceChildren();
        const a = data.analytics || {};
        const cards = [
            { label: dict.marketAvgModal, val: a.average_modal_price ? `₹${a.average_modal_price}/qtl` : "--" },
            { label: dict.marketBestMarket, val: a.best_market ? `${a.best_market.market_name} (₹${a.best_market.modal_price})` : "--" },
            { label: dict.marketRecordCount, val: String(a.record_count ?? 0) }
        ];
        cards.forEach(c => {
            const card = document.createElement("article");
            card.className = "metric-card";
            const s = document.createElement("span");
            s.textContent = c.label;
            const st = document.createElement("strong");
            st.textContent = c.val;
            card.append(s, st);
            summaryBox.appendChild(card);
        });
    }

    const wrap = document.getElementById("marketTableWrap");
    if (!wrap) return;
    wrap.replaceChildren();

    const records = data.records || [];
    if (!records.length) return;

    const table = document.createElement("table");
    table.className = "data-table";
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    [dict.marketCols.crop, dict.marketCols.market, dict.marketCols.range, dict.marketCols.modal, dict.marketCols.date, dict.marketCols.source].forEach(c => {
        const th = document.createElement("th");
        th.textContent = c;
        hr.appendChild(th);
    });
    thead.appendChild(hr);

    const tbody = document.createElement("tbody");
    records.forEach(rec => {
        const tr = document.createElement("tr");
        [
            rec.crop,
            `${rec.market_name} (${rec.state})`,
            `₹${rec.min_price} – ₹${rec.max_price}`,
            `₹${rec.modal_price} / qtl`,
            rec.price_date
        ].forEach(val => {
            const td = document.createElement("td");
            td.textContent = val;
            tr.appendChild(td);
        });
        const tdSrc = document.createElement("td");
        const pill = document.createElement("span");
        pill.className = `status-pill ${rec.data_source === "agmarknet_live" ? "ok" : ""}`;
        pill.textContent = dict.marketSources[rec.data_source] || rec.data_source;
        tdSrc.appendChild(pill);
        tr.appendChild(tdSrc);
        tbody.appendChild(tr);
    });

    table.append(thead, tbody);
    wrap.appendChild(table);
}

async function loadMarket() {
    const crop = document.getElementById("marketCropFilter")?.value || "";
    const qs = crop ? `?crop=${encodeURIComponent(crop)}` : "";
    try {
        const data = await apiRequest(`/api/market${qs}`);
        renderMarket(data);
    } catch {
        // Non-blocking
    }
}

// ---------------- LEAF IMAGE STRESS ANALYZER ----------------

function renderLeafResult(result) {
    latestLeafScan = result;
    const dict = t();
    if (!result) return;

    setText("leafConditionTitle", result.condition || dict.leafConditionDefault);
    setText("dashHealth", result.condition || dict.readyForScan);
    setText("leafConfidenceNote", result.confidence_note || "");
    setText("leafLimitationsNote", result.limitations || dict.leafLimitationsNote);

    const sevEl = document.getElementById("leafSeverityPill");
    if (sevEl) {
        sevEl.textContent = result.severity || dict.leafSeverityNotScanned;
        const sc = result.severity_code;
        sevEl.className = `status-pill ${sc === "high" ? "high" : sc === "moderate" || sc === "low" ? "low" : sc === "none" ? "ok" : ""}`;
    }

    const barsWrap = document.getElementById("leafMetricsBars");
    if (barsWrap) {
        barsWrap.replaceChildren();
        const m = result.metrics || {};
        const items = [
            { label: dict.leafBarHealthy, val: m.healthy_green_pct || 0, cls: "green" },
            { label: dict.leafBarYellow, val: m.chlorosis_yellow_pct || 0, cls: "yellow" },
            { label: dict.leafBarNecrotic, val: m.necrotic_spot_pct || 0, cls: "necrotic" },
            { label: dict.leafBarPale, val: m.pale_damage_pct || 0, cls: "pale" }
        ];
        items.forEach(item => {
            const row = document.createElement("div");
            row.className = "leaf-bar-row";
            const head = document.createElement("div");
            head.className = "leaf-bar-label";
            const l = document.createElement("span");
            l.textContent = item.label;
            const v = document.createElement("span");
            v.textContent = `${item.val}%`;
            head.append(l, v);

            const track = document.createElement("div");
            track.className = "leaf-bar-track";
            const fill = document.createElement("div");
            fill.className = `leaf-bar-fill ${item.cls}`;
            fill.style.width = `${Math.min(100, Math.max(0, Number(item.val) || 0))}%`;
            track.appendChild(fill);

            row.append(head, track);
            barsWrap.appendChild(row);
        });
    }

    const recList = document.getElementById("leafRecommendationsList");
    if (recList) {
        recList.replaceChildren();
        (result.recommendations || [dict.leafDefaultRec]).forEach(text => {
            const li = document.createElement("li");
            li.textContent = text;
            recList.appendChild(li);
        });
    }
    updateVoicePanelAvailability();
}

function renderLeafScansHistory(scans) {
    latestLeafScansList = Array.isArray(scans) ? scans : [];
    const wrap = document.getElementById("leafScansList");
    if (!wrap) return;
    wrap.replaceChildren();

    if (!latestLeafScansList.length) {
        wrap.textContent = t().leafHistoryEmpty;
        return;
    }

    const table = document.createElement("table");
    table.className = "data-table";
    const tbody = document.createElement("tbody");
    latestLeafScansList.slice(0, 8).forEach(s => {
        const tr = document.createElement("tr");
        [s.created_at, `${s.crop} (${s.field_name || "Main Field"})`, s.condition, `${s.severity} · Green ${s.healthy_green_pct}%`].forEach(val => {
            const td = document.createElement("td");
            td.textContent = val;
            tr.appendChild(td);
        });
        tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
}

async function loadLeafScans() {
    try {
        const data = await apiRequest("/api/leaf-scans");
        renderLeafScansHistory(data.scans || []);
    } catch {
        // Non-blocking
    }
}

// ---------------- NOTIFICATIONS & IN-APP ALERTS ----------------

async function triggerTestAlert() {
    const fieldName = document.getElementById("waterFieldSelect")?.value || "Main Field";
    const crop = document.getElementById("crop")?.value || "Maize";
    try {
        const res = await apiRequest("/api/alerts/test", {
            method: "POST",
            body: JSON.stringify({ field_name: fieldName, crop })
        });
        showMessage(
            "alertActionMsg",
            `Over-Irrigation Alert generated on website (${res.alert?.alert_id?.slice(0, 8)}): ${res.alert?.message || ""}`,
            false
        );
        loadNotifications();
    } catch (err) {
        showMessage("alertActionMsg", err.message, true);
    }
}

function renderNotifications(data) {
    const dict = t();
    const list = data?.alerts || data?.notifications || [];
    const unread = data?.unread_count ?? list.filter(item => item.status === "unread" || item.is_read === 0).length;
    latestNotifications = list;

    const badge = document.getElementById("navAlertCount");
    if (badge) {
        badge.textContent = String(unread);
        badge.hidden = unread <= 0;
    }

    const container = document.getElementById("notificationsList");
    if (!container) return;
    container.replaceChildren();

    if (!list.length) {
        const p = document.createElement("p");
        p.className = "muted";
        p.textContent = dict.alertsEmpty;
        container.appendChild(p);
        return;
    }

    const grid = document.createElement("div");
    grid.className = "alert-list";
    list.forEach(item => {
        const statusVal = item.status || (item.is_read ? "read" : "unread");
        const card = document.createElement("div");
        card.className = `alert-card ${item.severity || "info"} ${statusVal !== "unread" ? "read" : ""}`;

        const head = document.createElement("div");
        head.className = "alert-card-head";
        const title = document.createElement("strong");
        title.textContent = item.title;

        const pill = document.createElement("span");
        pill.className = `status-pill ${statusVal === "resolved" ? "ok" : statusVal === "read" ? "low" : "high"}`;
        pill.textContent = statusVal.toUpperCase();
        head.append(title, pill);

        const body = document.createElement("p");
        body.textContent = item.message;

        const meta = document.createElement("p");
        meta.className = "alert-meta-line";
        const parts = [item.created_at];
        if (item.field_name) parts.push(`Field: ${item.field_name}`);
        if (item.crop) parts.push(`Crop: ${item.crop}`);
        if (item.excess_water_liters !== null && item.excess_water_liters !== undefined && item.excess_percentage !== null && item.excess_percentage !== undefined) {
            parts.push(`Excess: ${Number(item.excess_water_liters).toLocaleString()} L (${Number(item.excess_percentage).toFixed(2)}%)`);
        }
        meta.textContent = parts.join(" · ");

        card.append(head, body, meta);

        if (item.alert_id) {
            const actions = document.createElement("div");
            actions.className = "alert-actions";

            const viewLink = document.createElement("a");
            viewLink.href = `/alerts/${encodeURIComponent(item.alert_id)}`;
            viewLink.className = "secondary-button link-btn";
            viewLink.textContent = dict.btnViewDetails;
            actions.appendChild(viewLink);

            if (statusVal === "unread") {
                const readBtn = document.createElement("button");
                readBtn.type = "button";
                readBtn.className = "secondary-button";
                readBtn.textContent = dict.btnMarkRead;
                readBtn.addEventListener("click", async () => {
                    await apiRequest(`/api/alerts/${encodeURIComponent(item.alert_id)}/read`, { method: "POST" });
                    loadNotifications();
                });
                actions.appendChild(readBtn);
            }

            if (statusVal !== "resolved") {
                const resBtn = document.createElement("button");
                resBtn.type = "button";
                resBtn.textContent = dict.btnResolve;
                resBtn.addEventListener("click", async () => {
                    await apiRequest(`/api/alerts/${encodeURIComponent(item.alert_id)}/resolve`, { method: "POST" });
                    loadNotifications();
                });
                actions.appendChild(resBtn);
            }
            card.appendChild(actions);
        }

        grid.appendChild(card);
    });
    container.appendChild(grid);
}

async function loadNotifications() {
    const typeFilter = document.getElementById("alertTypeFilter")?.value || "";
    const qs = typeFilter ? `?alert_type=${encodeURIComponent(typeFilter)}` : "";
    try {
        const data = await apiRequest(`/api/alerts${qs}`);
        renderNotifications(data);
    } catch {
        try {
            const fallback = await apiRequest("/api/notifications");
            renderNotifications(fallback);
        } catch {
            // Non-blocking
        }
    }
}

async function loadAnalytics() {
    try {
        const data = await apiRequest("/api/analytics");
        if (Array.isArray(data.trends)) {
            updateMoistureTrendChart(data.trends);
        }
        if (data.water_summary) {
            setText("dashWaterSaved", `${Number(data.water_summary.total_saved_liters || 0).toLocaleString()} L`);
        }
        if (data.latest_leaf_scan) {
            setText("dashHealth", data.latest_leaf_scan.condition);
        }
    } catch {
        // Non-blocking
    }
}

// ---------------- VOICE ASSISTANT ----------------

function getSpeechTextsForLang(lang) {
    const lines = [];
    if (latestAnalysis) {
        if (lang === "kn" && Array.isArray(latestAnalysis.kannada_recommendations) && latestAnalysis.kannada_recommendations.length) {
            lines.push(...latestAnalysis.kannada_recommendations);
        } else if (lang === "hi" && Array.isArray(latestAnalysis.hindi_recommendations) && latestAnalysis.hindi_recommendations.length) {
            lines.push(...latestAnalysis.hindi_recommendations);
        } else if (Array.isArray(latestAnalysis.english_recommendations) && latestAnalysis.english_recommendations.length) {
            lines.push(...latestAnalysis.english_recommendations);
        }
    }
    if (latestLeafScan && lang === "en" && latestLeafScan.condition) {
        lines.push(`Leaf stress screening: ${latestLeafScan.condition}, severity ${latestLeafScan.severity}.`);
    }
    return lines.filter(Boolean);
}

function findVoicesForLanguage(langCode) {
    if (!("speechSynthesis" in window)) return [];
    const voices = window.speechSynthesis.getVoices();
    const prefix = langCode.toLowerCase();
    const matched = voices.filter(
        v => v.lang && (v.lang.toLowerCase() === prefix || v.lang.toLowerCase().startsWith(`${prefix}-`) || v.lang.toLowerCase().startsWith(`${prefix}_`) || v.lang.toLowerCase().startsWith(prefix))
    );
    return matched.sort((a, b) => Number(Boolean(b.localService)) - Number(Boolean(a.localService)));
}

function findVoiceForLanguage(langCode) {
    const candidates = findVoicesForLanguage(langCode);
    return candidates.length ? candidates[0] : null;
}

function updateVoicePanelAvailability() {
    const dict = t();
    const listenBtn = document.getElementById("listenBtn");
    const fallbackBtn = document.getElementById("listenFallbackBtn");
    const stopBtn = document.getElementById("stopVoiceBtn");
    if (!listenBtn) return;

    if (stopBtn) stopBtn.hidden = !isSpeaking;

    if (!latestAnalysis && !latestLeafScan) {
        listenBtn.disabled = true;
        if (fallbackBtn) fallbackBtn.hidden = true;
        showMessage("voiceMessage", dict.voiceNeedAnalysis);
        return;
    }

    if (!("speechSynthesis" in window)) {
        listenBtn.disabled = true;
        if (fallbackBtn) fallbackBtn.hidden = true;
        showMessage("voiceMessage", dict.voiceUnsupported, true);
        return;
    }

    listenBtn.disabled = false;
    const nativeVoice = findVoiceForLanguage(currentLang);
    if (!nativeVoice && (currentLang === "kn" || currentLang === "hi")) {
        const enVoice = findVoiceForLanguage("en");
        if (fallbackBtn) {
            fallbackBtn.hidden = !enVoice;
            fallbackBtn.disabled = !enVoice;
        }
        showMessage("voiceMessage", dict.voiceNoNativeVoice(dict.langDisplayName), true);
    } else {
        if (fallbackBtn) fallbackBtn.hidden = true;
        showMessage("voiceMessage", dict.voiceReady);
    }
}

function speakLinesWithCandidates(lines, langCode, voiceCandidates, langLabel, allowDefaultOsFallback = false) {
    const dict = t();
    if (!("speechSynthesis" in window)) {
        showMessage("voiceMessage", dict.voiceUnsupported, true);
        return;
    }

    const cleanLines = (lines || []).map(line => String(line || "").trim()).filter(Boolean);
    if (!cleanLines.length) {
        showMessage("voiceMessage", dict.voiceNeedAnalysis, true);
        return;
    }

    const session = ++speechSessionId;
    const stopBtn = document.getElementById("stopVoiceBtn");
    const candidates = [...voiceCandidates];
    if (allowDefaultOsFallback) candidates.push(null);

    let candidateIndex = 0;

    const speakChunk = (lineIndex) => {
        if (session !== speechSessionId) return;
        if (lineIndex >= cleanLines.length) {
            isSpeaking = false;
            if (stopBtn) stopBtn.hidden = true;
            showMessage("voiceMessage", dict.voiceDone);
            return;
        }

        const voice = candidates[candidateIndex] || null;
        const utterance = new SpeechSynthesisUtterance(cleanLines[lineIndex]);
        utterance.lang = voice?.lang || (langCode === "en" ? "en-US" : langCode);
        if (voice) utterance.voice = voice;
        utterance.rate = 0.95;
        utterance.pitch = 1;

        utterance.onstart = () => {
            if (session !== speechSessionId) return;
            isSpeaking = true;
            if (stopBtn) stopBtn.hidden = false;
            showMessage("voiceMessage", dict.voiceSpeaking(langLabel));
        };

        utterance.onend = () => {
            if (session !== speechSessionId) return;
            speakChunk(lineIndex + 1);
        };

        utterance.onerror = (event) => {
            if (session !== speechSessionId) return;
            const errCode = event?.error || "";
            if (errCode === "canceled" || errCode === "interrupted") return;
            if (candidateIndex + 1 < candidates.length) {
                candidateIndex += 1;
                speakChunk(lineIndex);
                return;
            }
            isSpeaking = false;
            if (stopBtn) stopBtn.hidden = true;
            const detail = errCode ? ` (${errCode})` : "";
            showMessage("voiceMessage", `${dict.voiceError}${detail}`, true);
        };

        if (window.speechSynthesis.paused) window.speechSynthesis.resume();
        window.speechSynthesis.speak(utterance);
    };

    const startPlayback = () => {
        if (session !== speechSessionId) return;
        isSpeaking = true;
        if (stopBtn) stopBtn.hidden = false;
        showMessage("voiceMessage", dict.voiceSpeaking(langLabel));
        speakChunk(0);
    };

    if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
        setTimeout(startPlayback, 80);
    } else {
        startPlayback();
    }
}

function speakRecommendations() {
    const dict = t();
    if (!latestAnalysis && !latestLeafScan) {
        showMessage("voiceMessage", dict.voiceNeedAnalysis, true);
        return;
    }
    if (!("speechSynthesis" in window)) {
        showMessage("voiceMessage", dict.voiceUnsupported, true);
        return;
    }

    const voices = findVoicesForLanguage(currentLang);
    if (!voices.length) {
        if (currentLang === "kn" || currentLang === "hi") {
            const enVoice = findVoiceForLanguage("en");
            const fallbackBtn = document.getElementById("listenFallbackBtn");
            if (fallbackBtn) {
                fallbackBtn.hidden = !enVoice;
                fallbackBtn.disabled = !enVoice;
            }
            showMessage("voiceMessage", dict.voiceNoNativeVoice(dict.langDisplayName), true);
        } else {
            showMessage("voiceMessage", dict.voiceNoEnglishVoice, true);
        }
        return;
    }

    const lines = getSpeechTextsForLang(currentLang);
    speakLinesWithCandidates(lines, currentLang, voices, dict.langDisplayName, currentLang === "en");
}

function speakEnglishFallback() {
    const dict = t();
    if (!latestAnalysis && !latestLeafScan) {
        showMessage("voiceMessage", dict.voiceNeedAnalysis, true);
        return;
    }
    const enVoices = findVoicesForLanguage("en");
    if (!enVoices.length) {
        showMessage("voiceMessage", dict.voiceNoEnglishVoice, true);
        return;
    }
    const lines = getSpeechTextsForLang("en");
    speakLinesWithCandidates(lines, "en", enVoices, T.en.langDisplayName, true);
}

function stopSpeech() {
    speechSessionId += 1;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    isSpeaking = false;
    const stopBtn = document.getElementById("stopVoiceBtn");
    if (stopBtn) stopBtn.hidden = true;
    showMessage("voiceMessage", t().voiceStopped);
}

// ---------------- HISTORY ----------------

function renderHistory(records) {
    const dict = t();
    const container = document.getElementById("historyList");
    if (!container) return;
    container.replaceChildren();

    if (!Array.isArray(records) || !records.length) {
        const empty = document.createElement("p");
        empty.className = "muted";
        empty.textContent = dict.historyEmpty;
        container.appendChild(empty);
        return;
    }

    const grid = document.createElement("div");
    grid.className = "history-list-grid";

    const header = document.createElement("div");
    header.className = "history-item history-item-head";
    [dict.historyCols.timestamp, dict.historyCols.crop, dict.historyCols.moisture, dict.historyCols.ph, dict.historyCols.npk, dict.historyCols.status].forEach(label => {
        const span = document.createElement("span");
        span.textContent = label;
        header.appendChild(span);
    });
    grid.appendChild(header);

    records.forEach(record => {
        const row = document.createElement("div");
        row.className = "history-item";

        const ts = document.createElement("span");
        ts.textContent = record.created_at || "--";

        const crop = document.createElement("strong");
        crop.textContent = `${record.crop || "--"} (${record.field_name || "Main Field"})`;

        const moisture = document.createElement("span");
        moisture.textContent = `${record.moisture ?? "--"}%`;

        const ph = document.createElement("span");
        ph.textContent = `${record.ph ?? "--"}`;

        const npk = document.createElement("span");
        npk.textContent = `N:${record.nitrogen} P:${record.phosphorus} K:${record.potassium}`;

        const status = document.createElement("span");
        status.textContent = record.data_source === "simulated" ? "Simulated" : "Manual";

        row.append(ts, crop, moisture, ph, npk, status);
        grid.appendChild(row);
    });

    container.appendChild(grid);
}

async function loadHistory() {
    const container = document.getElementById("historyList");
    if (!container) return;
    container.textContent = t().historyLoading;
    try {
        const result = await apiRequest("/api/history");
        latestHistoryRecords = result.records || [];
        renderHistory(latestHistoryRecords);
    } catch (error) {
        container.textContent = error.message;
    }
}

// ---------------- AUTH ----------------

function updateAuthUI(user) {
    currentUser = user || null;
    const labelEl = document.getElementById("authUserLabel");
    const loggedInBox = document.getElementById("authLoggedInBox");
    const authForm = document.getElementById("authForm");
    const signedText = document.getElementById("authSignedInText");

    if (currentUser) {
        if (labelEl) labelEl.textContent = currentUser.full_name || currentUser.username;
        if (loggedInBox) loggedInBox.hidden = false;
        if (authForm) authForm.hidden = true;
        if (signedText) signedText.textContent = `Signed in as ${currentUser.full_name} (@${currentUser.username} · ${currentUser.role})`;
    } else {
        if (labelEl) labelEl.textContent = t().farmerLoginBtn;
        if (loggedInBox) loggedInBox.hidden = true;
        if (authForm) authForm.hidden = false;
    }
}

async function loadAuthSession() {
    try {
        const data = await apiRequest("/api/auth/me");
        updateAuthUI(data.user || null);
    } catch {
        updateAuthUI(null);
    }
}

// ---------------- LANGUAGE APPLICATION ----------------

function renderBackendStatus() {
    const dict = t();
    const badge = document.getElementById("backendStatus");
    const textEl = document.getElementById("backendStatusText");
    if (!badge || !textEl) return;

    if (backendStatusState === "connected") {
        badge.classList.remove("error");
        textEl.textContent = dict.backendConnected;
    } else if (backendStatusState === "unavailable") {
        badge.classList.add("error");
        textEl.textContent = dict.backendUnavailable;
    } else {
        badge.classList.remove("error");
        textEl.textContent = dict.backendChecking;
    }
}

function applyLanguage(lang) {
    if (!T[lang]) lang = "en";
    currentLang = lang;

    try {
        localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
        // Ignore storage errors
    }

    document.documentElement.lang = lang;
    const select = document.getElementById("languageSelect");
    if (select) select.value = lang;

    const dict = t();

    // Navigation & Brand
    setText("brandSubtitle", dict.brandSubtitle);
    setText("sidebarFooter", dict.sidebarFooter);
    setText("navDashboard", dict.navDashboard);
    setText("navAnalysis", dict.navAnalysis);
    setText("navWater", dict.navWater);
    setText("navSoil", dict.navSoil);
    setText("navMl", dict.navMl);
    setText("navWeather", dict.navWeather);
    setText("navMarket", dict.navMarket);
    setText("navMonitoring", dict.navMonitoring);
    setText("navRecommendations", dict.navRecommendations);
    // Preserve #navAlertCount inside #navAlerts
    const navAlertsEl = document.getElementById("navAlerts");
    if (navAlertsEl && navAlertsEl.firstChild && navAlertsEl.firstChild.nodeType === Node.TEXT_NODE) {
        navAlertsEl.firstChild.textContent = `${dict.navAlerts} `;
    }
    setText("navHistory", dict.navHistory);
    setText("navFeedback", dict.navFeedback);

    // Topbar
    setText("topbarEyebrow", dict.topbarEyebrow);
    setText("topbarTitle", dict.topbarTitle);
    setText("topbarSubtitle", dict.topbarSubtitle);
    setText("languageLabel", dict.languageLabel);
    if (!currentUser) setText("authUserLabel", dict.farmerLoginBtn);
    renderBackendStatus();

    // Overview
    setText("overviewEyebrow", dict.overviewEyebrow);
    setText("overviewTitle", dict.overviewTitle);
    setText("lblSelectedCrop", dict.lblSelectedCrop);
    setText("subSelectedCrop", dict.subSelectedCrop);
    setText("lblSoilMoisture", dict.lblSoilMoisture);
    setText("subSoilMoisture", dict.subSoilMoisture);
    setText("lblSoilPh", dict.lblSoilPh);
    setText("lblRainProb", dict.lblRainProb);
    setText("subRainProb", dict.subRainProb);
    setText("lblWaterSavedDash", dict.lblWaterSavedDash);
    setText("subWaterSavedDash", dict.subWaterSavedDash);
    setText("lblCropMonitoring", dict.lblCropMonitoring);
    setText("subCropMonitoring", dict.subCropMonitoring);
    setText("latestInsightEyebrow", dict.latestInsightEyebrow);
    setText("latestInsightTitle", dict.latestInsightTitle);

    // Analysis form
    setText("analysisEyebrow", dict.analysisEyebrow);
    setText("analysisTitle", dict.analysisTitle);
    setText("analysisSubtitle", dict.analysisSubtitle);
    setText("simulateSensorBtn", dict.simulateSensorBtn);
    setText("simulationBannerText", dict.simulationBannerText);
    setText("lblFieldSelect", dict.lblFieldSelect);
    setText("lblCrop", dict.lblCrop);
    setText("optSelectCrop", dict.optSelectCrop);
    setText("lblMoisture", dict.lblMoisture);
    setText("lblPh", dict.lblPh);
    setText("lblNitrogen", dict.lblNitrogen);
    setText("lblPhosphorus", dict.lblPhosphorus);
    setText("lblPotassium", dict.lblPotassium);
    setText("lblLatitude", dict.lblLatitude);
    setText("lblLongitude", dict.lblLongitude);
    setPlaceholder("moisture", dict.phMoisture);
    setPlaceholder("ph", dict.phPh);
    setPlaceholder("nitrogen", dict.phNitrogen);
    setPlaceholder("phosphorus", dict.phPhosphorus);
    setPlaceholder("potassium", dict.phPotassium);
    setPlaceholder("latitude", dict.phCoord);
    setPlaceholder("longitude", dict.phCoord);
    setText("analysisHelp", dict.analysisHelp);
    setText("analyzeBtn", dict.analyzeBtn);
    setText("checkWeatherBtn", dict.checkWeatherBtn);

    // Water section
    setText("waterEyebrow", dict.waterEyebrow);
    setText("waterTitle", dict.waterTitle);
    setText("waterSubtitle", dict.waterSubtitle);
    setText("lblTotalWaterUsed", dict.lblTotalWaterUsed);
    setText("subTotalWaterUsed", dict.subTotalWaterUsed);
    setText("lblTotalWaterSaved", dict.lblTotalWaterSaved);
    setText("lblOverIrrigationCount", dict.lblOverIrrigationCount);
    setText("subOverIrrigation", dict.subOverIrrigation);
    setText("lblDailyCropNeed", dict.lblDailyCropNeed);
    setText("waterLogHeading", dict.waterLogHeading);
    setText("lblWaterField", dict.lblWaterField);
    setText("lblWaterMethod", dict.lblWaterMethod);
    setText("lblWaterArea", dict.lblWaterArea);
    setText("lblWaterApplied", dict.lblWaterApplied);
    setText("logWaterBtn", dict.logWaterBtn);
    setText("calcScheduleBtn", dict.calcScheduleBtn);
    setText("waterScheduleTitle", dict.waterScheduleTitle);
    if (!latestAnalysis?.irrigation_plan) setText("waterScheduleText", dict.waterScheduleDefault);
    setText("addFieldHeading", dict.addFieldHeading);
    setText("lblNewFieldName", dict.lblNewFieldName);
    setText("lblNewFieldCrop", dict.lblNewFieldCrop);
    setText("lblNewFieldArea", dict.lblNewFieldArea);
    setText("lblNewFieldMethod", dict.lblNewFieldMethod);
    setText("addFieldBtn", dict.addFieldBtn);
    setText("waterChartTitle", dict.waterChartTitle);
    setText("waterChartEmpty", dict.waterChartEmpty);
    if (latestWaterData) renderWaterSection(latestWaterData);

    // Soil section
    setText("soilEyebrow", dict.soilEyebrow);
    setText("soilTitle", dict.soilTitle);
    setText("soilSubtitle", dict.soilSubtitle);
    setText("soilPhHeading", dict.soilPhHeading);
    setText("lblNitrogenTitle", dict.lblNitrogenTitle);
    setText("lblPhosphorusTitle", dict.lblPhosphorusTitle);
    setText("lblPotassiumTitle", dict.lblPotassiumTitle);
    setText("fertilizerHeading", dict.fertilizerHeading);
    setText("moistureTrendTitle", dict.moistureTrendTitle);
    setText("moistureTrendEmpty", dict.moistureTrendEmpty);
    if (latestMoistureTrends.length) updateMoistureTrendChart(latestMoistureTrends);

    // ML Predictor section
    setText("mlEyebrow", dict.mlEyebrow);
    setText("mlTitle", dict.mlTitle);
    setText("mlSubtitle", dict.mlSubtitle);
    setText("mlModelBadge", dict.mlModelBadge);
    setText("mlInputHeading", dict.mlInputHeading);
    setText("lblMlN", dict.lblMlN);
    setText("lblMlP", dict.lblMlP);
    setText("lblMlK", dict.lblMlK);
    setText("lblMlPh", dict.lblMlPh);
    setText("lblMlTemp", dict.lblMlTemp);
    setText("lblMlHum", dict.lblMlHum);
    setText("lblMlRain", dict.lblMlRain);
    setText("mlPredictBtn", dict.mlPredictBtn);
    setText("mlResultEyebrow", dict.mlResultEyebrow);
    if (latestMlPrediction) {
        renderMlPrediction(latestMlPrediction);
    } else {
        setText("mlTopCropTitle", dict.mlTopCropDefault);
        if (latestMlInfo) renderMlInfo(latestMlInfo);
    }

    // Weather section
    setText("weatherEyebrow", dict.weatherEyebrow);
    setText("weatherTitle", dict.weatherTitle);
    setText("weatherSubtitle", dict.weatherSubtitle);
    setText("lblCurrentTemp", dict.lblCurrentTemp);
    setText("lblWeatherRainProb", dict.lblWeatherRainProb);
    setText("lblExpectedRainfall", dict.lblExpectedRainfall);
    setText("lblMaxTemp", dict.lblMaxTemp);
    setText("lblWeatherEt0", dict.lblWeatherEt0);
    setText("weatherWarningsTitle", dict.weatherWarningsTitle);
    setText("weatherChartTitle", dict.weatherChartTitle);
    setText("weatherChartEmpty", dict.weatherChartEmpty);

    // Market section
    setText("marketEyebrow", dict.marketEyebrow);
    setText("marketTitle", dict.marketTitle);
    setText("marketSubtitle", dict.marketSubtitle);
    setText("lblMarketFilter", dict.lblMarketFilter);
    setText("refreshMarketBtn", dict.refreshMarketBtn);
    setText("logMarketHeading", dict.logMarketHeading);
    setText("lblMarketCrop", dict.lblMarketCrop);
    setText("lblMarketName", dict.lblMarketName);
    setText("lblMarketMin", dict.lblMarketMin);
    setText("lblMarketModal", dict.lblMarketModal);
    setText("lblMarketMax", dict.lblMarketMax);
    setText("saveMarketBtn", dict.saveMarketBtn);
    if (latestMarketData) renderMarket(latestMarketData);

    // Leaf stress monitoring section
    setText("heroPhotoTitle", dict.heroPhotoTitle);
    setText("heroPhotoSubtitle", dict.heroPhotoSubtitle);
    setText("lblCropVisualPick", dict.lblCropVisualPick);
    setText("monitoringEyebrow", dict.monitoringEyebrow);
    setText("monitoringTitle", dict.monitoringTitle);
    setText("monitoringSubtitle", dict.monitoringSubtitle);
    setText("leafModelBadge", dict.leafModelBadge);
    setText("lblLeafCrop", dict.lblLeafCrop);
    setText("lblLeafField", dict.lblLeafField);
    setText("lblLeafFile", dict.lblLeafFile);
    setText("lblLeafSamples", dict.lblLeafSamples);
    setText("leafSampleHealthy", dict.leafSampleHealthy);
    setText("leafSampleChlorosis", dict.leafSampleChlorosis);
    setText("leafSampleBlight", dict.leafSampleBlight);
    setText("scanLeafBtn", dict.scanLeafBtn);
    setText("leafResultEyebrow", dict.leafResultEyebrow);
    setText("leafRecHeading", dict.leafRecHeading);
    setText("leafHistoryHeading", dict.leafHistoryHeading);
    if (latestLeafScan) {
        renderLeafResult(latestLeafScan);
    } else {
        setText("dashHealth", dict.readyForScan);
        setText("leafConditionTitle", dict.leafConditionDefault);
        setText("leafSeverityPill", dict.leafSeverityNotScanned);
        setText("leafLimitationsNote", dict.leafLimitationsNote);
    }
    if (latestLeafScansList.length) renderLeafScansHistory(latestLeafScansList);

    // Recommendations, Scenario & Voice
    setText("recEyebrow", dict.recEyebrow);
    setText("recTitle", dict.recTitle);
    setText("recRuleNote", dict.recRuleNote);
    renderScenarioCalculator();
    setText("voiceTitle", dict.voiceTitle);
    setText("voiceSubtitle", dict.voiceSubtitle);
    setText("listenBtn", dict.listenBtn);
    setText("listenFallbackBtn", dict.listenFallbackBtn);
    setText("stopVoiceBtn", dict.stopVoiceBtn);

    // Farmer Alerts (in-app)
    setText("alertsEyebrow", dict.alertsEyebrow);
    setText("alertsTitle", dict.alertsTitle);
    setText("alertsSubtitle", dict.alertsSubtitle);
    setText("testAlertBtn", dict.testAlertBtn);
    setText("markAllReadBtn", dict.markAllReadBtn);
    setText("alertFeedHeading", dict.alertFeedHeading);
    setText("lblAlertTypeFilter", dict.lblAlertTypeFilter);
    renderNotifications({
        alerts: latestNotifications,
        unread_count: latestNotifications.filter(n => (n.status || (n.is_read ? "read" : "unread")) === "unread").length
    });

    // History
    setText("historyEyebrow", dict.historyEyebrow);
    setText("historyTitle", dict.historyTitle);
    setText("historyBtn", dict.historyBtn);
    if (latestHistoryRecords !== null) renderHistory(latestHistoryRecords);

    // Feedback
    setText("feedbackEyebrow", dict.feedbackEyebrow);
    setText("feedbackTitle", dict.feedbackTitle);
    setText("lblHelpful", dict.lblHelpful);
    setText("lblCompleted", dict.lblCompleted);
    setText("optHelpfulYes", dict.optYes);
    setText("optHelpfulNo", dict.optNo);
    setText("optCompletedYes", dict.optYes);
    setText("optCompletedNo", dict.optNo);
    setText("lblComments", dict.lblComments);
    setPlaceholder("comments", dict.phComments);
    setText("submitFeedbackBtn", dict.submitFeedbackBtn);
    setText("footerText", dict.footerText);

    if (latestAnalysis) {
        displayAnalysis(latestAnalysis);
    } else {
        setText("lastUpdated", dict.noAnalysisYet);
        setText("dashPHCondition", dict.awaitingData);
        setText("latestRecommendation", dict.latestRecPlaceholder);
        setText("soilPHCondition", dict.awaitingAnalysis);
        setText("soilPHMessage", dict.soilPhDefaultMsg);
        setText("soilPHGuidance", "");
        updatePill("nitrogenStatus", null);
        updatePill("phosphorusStatus", null);
        updatePill("potassiumStatus", null);
        setText("nitrogenMessage", dict.nutrientDefaultMsg);
        setText("phosphorusMessage", dict.nutrientDefaultMsg);
        setText("potassiumMessage", dict.nutrientDefaultMsg);
        setText("guidanceSource", "");
        setText("recommendationPlaceholder", dict.recPlaceholder);

        if (latestWeather) {
            displayWeather(latestWeather);
            updateRainChart(latestWeatherTrends);
        } else {
            setText("weatherProvider", dict.providerNotLoaded);
            setText("weatherStatus", "");
            const warningList = document.getElementById("weatherWarnings");
            if (warningList) {
                warningList.replaceChildren();
                const li = document.createElement("li");
                li.textContent = dict.weatherDefaultWarning;
                warningList.appendChild(li);
            }
        }
        updateVoicePanelAvailability();
    }
    refreshStatusMessages();
}

// ---------------- EVENT BINDINGS ----------------

function setupEventListeners() {
    const langSelect = document.getElementById("languageSelect");
    if (langSelect) {
        langSelect.addEventListener("change", event => {
            stopSpeech();
            applyLanguage(event.target.value);
        });
    }

    const menuToggle = document.getElementById("menuToggle");
    const sidebar = document.getElementById("sidebar");
    const sidebarClose = document.getElementById("sidebarClose");
    const sidebarBackdrop = document.getElementById("sidebarBackdrop");

    function setSidebarOpen(open) {
        if (!sidebar) return;
        sidebar.classList.toggle("open", open);
        if (menuToggle) menuToggle.setAttribute("aria-expanded", String(open));
        if (sidebarBackdrop) sidebarBackdrop.hidden = !open;
    }

    if (menuToggle && sidebar) {
        menuToggle.addEventListener("click", () => setSidebarOpen(!sidebar.classList.contains("open")));
        sidebar.querySelectorAll("nav a").forEach(link => link.addEventListener("click", () => setSidebarOpen(false)));
    }
    if (sidebarClose) sidebarClose.addEventListener("click", () => setSidebarOpen(false));
    if (sidebarBackdrop) sidebarBackdrop.addEventListener("click", () => setSidebarOpen(false));
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && sidebar?.classList.contains("open")) setSidebarOpen(false);
    });

    // Sensor Simulation Button
    const simBtn = document.getElementById("simulateSensorBtn");
    if (simBtn) {
        simBtn.addEventListener("click", async () => {
            const crop = document.getElementById("crop")?.value || "Maize";
            try {
                const sim = await apiRequest(`/api/simulate?crop=${encodeURIComponent(crop)}`);
                document.getElementById("crop").value = sim.crop;
                document.getElementById("moisture").value = sim.moisture;
                document.getElementById("ph").value = sim.ph;
                document.getElementById("nitrogen").value = sim.nitrogen;
                document.getElementById("phosphorus").value = sim.phosphorus;
                document.getElementById("potassium").value = sim.potassium;
                analysisDataSource = "simulated";
                const banner = document.getElementById("simulationBanner");
                if (banner) banner.hidden = false;
                renderScenarioCalculator();
            } catch (err) {
                showMessage("analysisMessage", err.message, true);
            }
        });
    }

    ["moisture", "ph", "nitrogen", "phosphorus", "potassium"].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener("input", () => {
                analysisDataSource = "manual";
                const banner = document.getElementById("simulationBanner");
                if (banner) banner.hidden = true;
                if (id === "moisture") renderScenarioCalculator();
            });
        }
    });

    // Sync selected field metadata into form
    const fieldSel = document.getElementById("analysisFieldSelect");
    if (fieldSel) {
        fieldSel.addEventListener("change", () => {
            const f = latestFields.find(item => item.name === fieldSel.value);
            if (!f) return;
            if (document.getElementById("crop")) document.getElementById("crop").value = f.crop;
            if (f.latitude !== null && f.longitude !== null) {
                document.getElementById("latitude").value = f.latitude;
                document.getElementById("longitude").value = f.longitude;
            }
        });
    }

    const waterFieldSel = document.getElementById("waterFieldSelect");
    if (waterFieldSel) {
        waterFieldSel.addEventListener("change", () => {
            const f = latestFields.find(item => item.name === waterFieldSel.value);
            if (!f) return;
            if (document.getElementById("waterArea")) document.getElementById("waterArea").value = f.area_acres;
            if (document.getElementById("waterMethod")) document.getElementById("waterMethod").value = f.irrigation_method;
        });
    }

    // Farm Analysis Form
    const analysisForm = document.getElementById("analysisForm");
    if (analysisForm) {
        analysisForm.addEventListener("submit", async event => {
            event.preventDefault();
            const dict = t();
            const data = getFormData();
            const error = validateForm(data);
            if (error) {
                showMessage("analysisMessage", error, true);
                return;
            }

            const button = document.getElementById("analyzeBtn");
            if (button) {
                button.disabled = true;
                button.textContent = dict.analyzingBtn;
            }
            showMessage("analysisMessage", dict.analyzingMsg, false, "analyzingMsg");

            try {
                const result = await apiRequest("/api/analyze", {
                    method: "POST",
                    body: JSON.stringify(data)
                });
                displayAnalysis(result);
                showMessage("analysisMessage", t().analysisSuccess, false, "analysisSuccess");
                loadHistory();
                loadNotifications();
            } catch (err) {
                showMessage("analysisMessage", err.message, true);
            } finally {
                if (button) {
                    button.disabled = false;
                    button.textContent = t().analyzeBtn;
                }
            }
        });
    }

    // Standalone Weather Check
    const checkWeatherBtn = document.getElementById("checkWeatherBtn");
    if (checkWeatherBtn) {
        checkWeatherBtn.addEventListener("click", async () => {
            const dict = t();
            const latRaw = document.getElementById("latitude")?.value?.trim() || "";
            const lonRaw = document.getElementById("longitude")?.value?.trim() || "";
            if (!latRaw || !lonRaw) {
                showMessage("analysisMessage", dict.weatherCheckCoordsRequired, true, "weatherCheckCoordsRequired");
                return;
            }
            const lat = Number(latRaw);
            const lon = Number(lonRaw);
            if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
                showMessage("analysisMessage", dict.errLatitude, true, "errLatitude");
                return;
            }
            if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
                showMessage("analysisMessage", dict.errLongitude, true, "errLongitude");
                return;
            }

            checkWeatherBtn.disabled = true;
            checkWeatherBtn.textContent = dict.checkingWeatherBtn;

            try {
                const params = new URLSearchParams({ latitude: String(lat), longitude: String(lon) });
                const weather = await apiRequest(`/api/weather?${params.toString()}`);
                displayWeather(weather);
                renderScenarioCalculator();
                updateRainChart(weather.weather_trends || weather.forecast_days || []);
                showMessage(
                    "analysisMessage",
                    weather.available ? t().weatherCheckDone : t().weatherCheckUnavailable,
                    !weather.available,
                    weather.available ? "weatherCheckDone" : "weatherCheckUnavailable"
                );
            } catch (err) {
                showMessage("analysisMessage", err.message, true);
            } finally {
                checkWeatherBtn.disabled = false;
                checkWeatherBtn.textContent = t().checkWeatherBtn;
            }
        });
    }

    // Water Log & Schedule
    const waterLogForm = document.getElementById("waterLogForm");
    if (waterLogForm) {
        waterLogForm.addEventListener("submit", async event => {
            event.preventDefault();
            const fieldName = document.getElementById("waterFieldSelect")?.value || "Main Field";
            const fieldObj = latestFields.find(f => f.name === fieldName);
            const crop = fieldObj?.crop || document.getElementById("crop")?.value || "Maize";

            const payload = {
                field_id: fieldObj?.field_id || null,
                field_name: fieldName,
                crop,
                irrigation_method: document.getElementById("waterMethod")?.value || "Drip",
                area_acres: Number(document.getElementById("waterArea")?.value || 1.0),
                water_applied_liters: Number(document.getElementById("waterApplied")?.value),
                soil_moisture: getCurrentMoistureInput(),
                latitude: document.getElementById("latitude")?.value?.trim() || fieldObj?.latitude || null,
                longitude: document.getElementById("longitude")?.value?.trim() || fieldObj?.longitude || null,
                data_source: analysisDataSource
            };

            try {
                const res = await apiRequest("/api/water/log", {
                    method: "POST",
                    body: JSON.stringify(payload)
                });
                if (res.plan) {
                    setText("waterRecommendedNow", `${Number(res.plan.recommended_liters).toLocaleString()} L`);
                    setText("waterScheduleText", res.plan.schedule_summary);
                }
                const isOver = Boolean(res.log?.over_irrigation);
                showMessage(
                    "waterMessage",
                    isOver ? res.log.alert_reason : t().waterLoggedOk,
                    isOver
                );
                loadWaterLogs();
                loadNotifications();
            } catch (err) {
                showMessage("waterMessage", err.message, true);
            }
        });
    }

    const calcScheduleBtn = document.getElementById("calcScheduleBtn");
    if (calcScheduleBtn) {
        calcScheduleBtn.addEventListener("click", async () => {
            const fieldName = document.getElementById("waterFieldSelect")?.value || "Main Field";
            const fieldObj = latestFields.find(f => f.name === fieldName);
            const payload = {
                crop: fieldObj?.crop || document.getElementById("crop")?.value || "Maize",
                irrigation_method: document.getElementById("waterMethod")?.value || "Drip",
                area_acres: Number(document.getElementById("waterArea")?.value || 1.0),
                soil_moisture: getCurrentMoistureInput(),
                latitude: document.getElementById("latitude")?.value?.trim() || fieldObj?.latitude || null,
                longitude: document.getElementById("longitude")?.value?.trim() || fieldObj?.longitude || null
            };
            try {
                const res = await apiRequest("/api/water/schedule", {
                    method: "POST",
                    body: JSON.stringify(payload)
                });
                if (res.schedule) {
                    setText("waterRecommendedNow", `${Number(res.schedule.recommended_liters).toLocaleString()} L`);
                    setText("waterScheduleText", res.schedule.schedule_summary);
                }
            } catch (err) {
                showMessage("waterMessage", err.message, true);
            }
        });
    }

    // Add Field Form
    const fieldForm = document.getElementById("fieldForm");
    if (fieldForm) {
        fieldForm.addEventListener("submit", async event => {
            event.preventDefault();
            const payload = {
                name: document.getElementById("newFieldName")?.value?.trim(),
                crop: document.getElementById("newFieldCrop")?.value,
                area_acres: Number(document.getElementById("newFieldArea")?.value),
                irrigation_method: document.getElementById("newFieldMethod")?.value,
                latitude: document.getElementById("latitude")?.value?.trim() || null,
                longitude: document.getElementById("longitude")?.value?.trim() || null
            };
            try {
                await apiRequest("/api/fields", { method: "POST", body: JSON.stringify(payload) });
                showMessage("fieldMessage", t().fieldSavedOk, false, "fieldSavedOk");
                fieldForm.reset();
                loadFields();
            } catch (err) {
                showMessage("fieldMessage", err.message, true);
            }
        });
    }

    // Market Filter & Price Entry
    const marketFilter = document.getElementById("marketCropFilter");
    if (marketFilter) marketFilter.addEventListener("change", loadMarket);
    const refreshMarketBtn = document.getElementById("refreshMarketBtn");
    if (refreshMarketBtn) refreshMarketBtn.addEventListener("click", loadMarket);

    const marketEntryForm = document.getElementById("marketEntryForm");
    if (marketEntryForm) {
        marketEntryForm.addEventListener("submit", async event => {
            event.preventDefault();
            const payload = {
                crop: document.getElementById("marketEntryCrop")?.value,
                market_name: document.getElementById("marketEntryName")?.value?.trim(),
                min_price: Number(document.getElementById("marketEntryMin")?.value),
                modal_price: Number(document.getElementById("marketEntryModal")?.value),
                max_price: Number(document.getElementById("marketEntryMax")?.value)
            };
            try {
                await apiRequest("/api/market", { method: "POST", body: JSON.stringify(payload) });
                showMessage("marketEntryMsg", t().marketSavedOk, false, "marketSavedOk");
                marketEntryForm.reset();
                loadMarket();
            } catch (err) {
                showMessage("marketEntryMsg", err.message, true);
            }
        });
    }

    // Visual Crop Photo Selector sync
    function syncCropPhotoCards(selectedCrop) {
        document.querySelectorAll("#cropPhotoGallery .crop-photo-card").forEach(card => {
            card.classList.toggle("active", card.dataset.crop === selectedCrop);
        });
    }

    const cropSelect = document.getElementById("crop");
    if (cropSelect) {
        cropSelect.addEventListener("change", () => syncCropPhotoCards(cropSelect.value));
        syncCropPhotoCards(cropSelect.value);
    }

    document.querySelectorAll("#cropPhotoGallery .crop-photo-card").forEach(card => {
        card.addEventListener("click", () => {
            const chosen = card.dataset.crop;
            if (!chosen) return;
            if (cropSelect) cropSelect.value = chosen;
            const leafCropSel = document.getElementById("leafCrop");
            if (leafCropSel) leafCropSel.value = chosen;
            syncCropPhotoCards(chosen);
        });
    });

    // Leaf Image Preview & Scan (supports manual upload + sample reference photos)
    let selectedSampleLeafFile = null;

    async function runLeafScan(file) {
        if (!file) {
            showMessage("leafScanMessage", "Please choose a leaf photo first.", true);
            return;
        }
        const btn = document.getElementById("scanLeafBtn");
        if (btn) {
            btn.disabled = true;
            btn.textContent = t().scanningLeafBtn;
        }
        const fd = new FormData();
        fd.append("image", file);
        fd.append("crop", document.getElementById("leafCrop")?.value || "Maize");
        fd.append("field_name", document.getElementById("leafFieldSelect")?.value || "Main Field");

        try {
            const res = await apiRequest("/api/leaf-scan", { method: "POST", body: fd });
            renderLeafResult(res);
            showMessage("leafScanMessage", t().leafScanComplete, false, "leafScanComplete");
            loadLeafScans();
            loadNotifications();
        } catch (err) {
            showMessage("leafScanMessage", err.message, true);
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = t().scanLeafBtn;
            }
        }
    }

    const leafInput = document.getElementById("leafImageInput");
    if (leafInput) {
        leafInput.addEventListener("change", () => {
            selectedSampleLeafFile = null;
            const file = leafInput.files?.[0];
            const wrap = document.getElementById("leafPreviewWrap");
            const img = document.getElementById("leafPreviewImg");
            if (!file || !wrap || !img) return;
            const reader = new FileReader();
            reader.onload = () => {
                img.src = reader.result;
                wrap.hidden = false;
            };
            reader.readAsDataURL(file);
        });
    }

    document.querySelectorAll("#leafSampleGallery .leaf-sample-card").forEach(card => {
        card.addEventListener("click", async () => {
            const sampleUrl = card.dataset.sample;
            const fname = card.dataset.filename || "sample-leaf.jpg";
            if (!sampleUrl) return;
            const wrap = document.getElementById("leafPreviewWrap");
            const img = document.getElementById("leafPreviewImg");
            if (wrap && img) {
                img.src = sampleUrl;
                wrap.hidden = false;
            }
            try {
                const resp = await fetch(sampleUrl);
                if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                const blob = await resp.blob();
                selectedSampleLeafFile = new File([blob], fname, { type: blob.type || "image/jpeg" });
                await runLeafScan(selectedSampleLeafFile);
            } catch (err) {
                showMessage("leafScanMessage", `Could not load sample leaf photo: ${err.message}`, true);
            }
        });
    });

    const leafForm = document.getElementById("leafScanForm");
    if (leafForm) {
        leafForm.addEventListener("submit", async event => {
            event.preventDefault();
            const file = document.getElementById("leafImageInput")?.files?.[0] || selectedSampleLeafFile;
            await runLeafScan(file);
        });
    }

    // ML Crop Suitability Predictor Form
    const mlForm = document.getElementById("mlPredictForm");
    if (mlForm) {
        mlForm.addEventListener("submit", async event => {
            event.preventDefault();
            const payload = {
                nitrogen: Number(document.getElementById("mlN")?.value),
                phosphorus: Number(document.getElementById("mlP")?.value),
                potassium: Number(document.getElementById("mlK")?.value),
                ph: Number(document.getElementById("mlPh")?.value),
                temperature: Number(document.getElementById("mlTemp")?.value),
                humidity: Number(document.getElementById("mlHum")?.value),
                rainfall: Number(document.getElementById("mlRain")?.value),
                selected_crop: document.getElementById("crop")?.value || null
            };
            try {
                const pred = await apiRequest("/api/ml/predict", {
                    method: "POST",
                    body: JSON.stringify(payload)
                });
                renderMlPrediction(pred);
                showMessage("mlPredictMsg", t().mlPredictedSuccess, false, "mlPredictedSuccess");
            } catch (err) {
                showMessage("mlPredictMsg", err.message, true);
            }
        });
    }

    // Scenario Explorer Buttons
    document.querySelectorAll("#scenarioButtons .scenario-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            selectedScenario = btn.dataset.scenario || "irrigate_today";
            renderScenarioCalculator();
        });
    });

    // Voice Buttons
    const listenBtn = document.getElementById("listenBtn");
    if (listenBtn) listenBtn.addEventListener("click", speakRecommendations);
    const fallbackBtn = document.getElementById("listenFallbackBtn");
    if (fallbackBtn) fallbackBtn.addEventListener("click", speakEnglishFallback);
    const stopBtn = document.getElementById("stopVoiceBtn");
    if (stopBtn) stopBtn.addEventListener("click", stopSpeech);

    if ("speechSynthesis" in window) {
        window.speechSynthesis.onvoiceschanged = () => updateVoicePanelAvailability();
    }

    // Alerts Mark All Read, Filter & Push Controls
    const markAllReadBtn = document.getElementById("markAllReadBtn");
    if (markAllReadBtn) {
        markAllReadBtn.addEventListener("click", async () => {
            try {
                await apiRequest("/api/notifications/read", { method: "POST", body: JSON.stringify({}) });
                loadNotifications();
            } catch {
                // Ignore
            }
        });
    }

    const alertTypeFilter = document.getElementById("alertTypeFilter");
    if (alertTypeFilter) alertTypeFilter.addEventListener("change", loadNotifications);

    const testAlertBtn = document.getElementById("testAlertBtn");
    if (testAlertBtn) testAlertBtn.addEventListener("click", triggerTestAlert);

    // History & Feedback
    const historyBtn = document.getElementById("historyBtn");
    if (historyBtn) historyBtn.addEventListener("click", loadHistory);

    const feedbackForm = document.getElementById("feedbackForm");
    if (feedbackForm) {
        feedbackForm.addEventListener("submit", async event => {
            event.preventDefault();
            const feedback = {
                helpful: document.getElementById("helpful")?.value || "yes",
                completed: document.getElementById("completed")?.value || "yes",
                comments: document.getElementById("comments")?.value || "",
                analysis_id: latestAnalysis?.analysis_id || null
            };
            try {
                await apiRequest("/api/feedback", { method: "POST", body: JSON.stringify(feedback) });
                showMessage("feedbackMessage", t().feedbackSuccess, false, "feedbackSuccess");
                event.target.reset();
            } catch (err) {
                showMessage("feedbackMessage", err.message, true);
            }
        });
    }

    // Auth Modal
    const authOpen = document.getElementById("authOpenBtn");
    const authModal = document.getElementById("authModal");
    const authClose = document.getElementById("authCloseBtn");
    const authMode = document.getElementById("authMode");
    const authFullNameWrap = document.getElementById("authFullNameWrap");
    const authForm = document.getElementById("authForm");
    const logoutBtn = document.getElementById("logoutBtn");

    if (authOpen && authModal) authOpen.addEventListener("click", () => { authModal.hidden = false; });
    if (authClose && authModal) authClose.addEventListener("click", () => { authModal.hidden = true; });
    if (authModal) {
        authModal.addEventListener("click", e => {
            if (e.target === authModal) authModal.hidden = true;
        });
    }
    if (authMode && authFullNameWrap) {
        authMode.addEventListener("change", () => {
            authFullNameWrap.hidden = authMode.value !== "register";
        });
    }
    if (authForm) {
        authForm.addEventListener("submit", async event => {
            event.preventDefault();
            const isReg = authMode?.value === "register";
            const endpoint = isReg ? "/api/auth/register" : "/api/auth/login";
            const payload = {
                username: document.getElementById("authUsername")?.value?.trim(),
                password: document.getElementById("authPassword")?.value || "",
                full_name: document.getElementById("authFullName")?.value?.trim() || ""
            };
            try {
                const res = await apiRequest(endpoint, { method: "POST", body: JSON.stringify(payload) });
                updateAuthUI(res.user);
                showMessage("authMessage", "Signed in successfully.");
                if (authModal) authModal.hidden = true;
            } catch (err) {
                showMessage("authMessage", err.message, true);
            }
        });
    }
    if (logoutBtn) {
        logoutBtn.addEventListener("click", async () => {
            try {
                await apiRequest("/api/auth/logout", { method: "POST" });
                updateAuthUI(null);
            } catch {
                // Ignore
            }
        });
    }
}

async function checkBackend() {
    try {
        await apiRequest("/api/health");
        backendStatusState = "connected";
    } catch {
        backendStatusState = "unavailable";
    }
    renderBackendStatus();
}

function initApp() {
    let savedLang = "en";
    try {
        const stored = localStorage.getItem(LANG_STORAGE_KEY);
        if (stored && T[stored]) savedLang = stored;
    } catch {
        savedLang = "en";
    }

    setupEventListeners();
    applyLanguage(savedLang);
    checkBackend();
    loadAuthSession();
    loadFields();
    loadWaterLogs();
    loadMarket();
    loadLeafScans();
    loadMlInfo();
    loadNotifications();
    loadAnalytics();
    loadHistory();
    setupPwaInstall();
}

function setupPwaInstall() {
    if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    let deferredPrompt = null;
    const installBtn = document.getElementById("installPwaBtn");
    window.addEventListener("beforeinstallprompt", event => {
        event.preventDefault();
        deferredPrompt = event;
        if (installBtn) installBtn.hidden = false;
    });
    if (installBtn) {
        installBtn.addEventListener("click", async () => {
            if (!deferredPrompt) return;
            deferredPrompt.prompt();
            await deferredPrompt.userChoice.catch(() => {});
            deferredPrompt = null;
            installBtn.hidden = true;
        });
    }
}

initApp();
