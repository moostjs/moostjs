<script setup lang="ts">
import CoverageSection from './CoverageSection.vue'
import DevSection from './DevSection.vue'
import EventsSection from './EventsSection.vue'
import FamilySection from './FamilySection.vue'
import HeroSection from './HeroSection.vue'
import InterceptorSection from './InterceptorSection.vue'
import LazySection from './LazySection.vue'
import ModelSection from './ModelSection.vue'
import ModulesSection from './ModulesSection.vue'
import SkillSection from './SkillSection.vue'
import SpeedSection from './SpeedSection.vue'
import StartSection from './StartSection.vue'
import TraceSection from './TraceSection.vue'
import UploadSection from './UploadSection.vue'
import WorkflowSection from './WorkflowSection.vue'
import './home.css'
</script>

<template>
    <div class="landing">
        <HeroSection />
        <EventsSection />
        <ModulesSection />
        <InterceptorSection />
        <LazySection />
        <UploadSection />
        <ModelSection />
        <WorkflowSection />
        <TraceSection />
        <DevSection />
        <!-- Figures of /webapp/benchmarks. The page also holds without this section. -->
        <SpeedSection />
        <CoverageSection />
        <SkillSection />
        <FamilySection />
        <StartSection />
    </div>
</template>
