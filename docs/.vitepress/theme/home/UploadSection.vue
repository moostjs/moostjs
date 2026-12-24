<script setup lang="ts">
import MarkedCode from './MarkedCode.vue'
import SectionHead from './SectionHead.vue'

const CODE = `
@Post('documents')
async upload(
  ‹own|@UploadedFile({ maxSize: 50 * 1024 * 1024 })› file: BodyPart,
) {
  const bytes = await file.saveTo(join(UPLOADS, randomUUID()))
  return { bytes, name: file.filename }
}`
</script>

<template>
    <section>
        <div class="inner split">
            <SectionHead
                decorator="@UploadedFile()"
                title="Files stream to disk."
                line="Saved as they arrive, never held whole in memory."
                more="/webapp/request#file-uploads"
                about="file uploads"
            />
            <div class="pair">
                <div class="sheet night">
                    <MarkedCode :code="CODE" />
                </div>
                <ul>
                    <li>
                        <p><b>report.pdf</b> 2 MB</p>
                        <p class="status"><i>201</i> Created</p>
                        <code>{"bytes":2097152,"name":"report.pdf"}</code>
                    </li>
                    <li class="refused">
                        <p><b>video.mp4</b> 60 MB</p>
                        <p class="status"><i>413</i> Payload Too Large</p>
                        <span>No file is left behind.</span>
                    </li>
                </ul>
            </div>
        </div>
    </section>
</template>

<style scoped>
.pair {
    display: grid;
    gap: 16px;
}
ul {
    display: grid;
    gap: 16px;
    margin: 0;
    padding: 0;
    list-style: none;
}
li {
    display: grid;
    gap: 8px;
    align-content: start;
    min-width: 0;
    margin: 0;
    padding: 16px 18px;
    border: 2px solid #0a7550;
    border-radius: 14px;
    font-size: 15px;
}
.refused {
    border-color: #c4126c;
}
p {
    margin: 0;
    line-height: 1.4;
}
p b {
    font-size: 17px;
}
.status {
    font-weight: 650;
}
i {
    margin-right: 6px;
    padding: 1px 10px;
    border-radius: 6px;
    background: #0a7550;
    color: #fff;
    font-size: 14px;
    font-style: normal;
}
.refused i {
    background: #c4126c;
}
code {
    font-family: var(--vp-font-family-mono);
    font-size: 12.5px;
    overflow-wrap: anywhere;
}
span {
    color: var(--vp-c-text-2);
}
@media (min-width: 640px) {
    ul {
        grid-template-columns: 1fr 1fr;
    }
}
/* The other way round than the section above. */
@media (min-width: 1080px) {
    .landing .split {
        grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
    }
    .pair {
        order: -1;
    }
}
</style>
