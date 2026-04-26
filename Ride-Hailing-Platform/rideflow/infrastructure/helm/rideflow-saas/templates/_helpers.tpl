{{/*
Chart name
*/}}
{{- define "rideflow-saas.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Fullname with release
*/}}
{{- define "rideflow-saas.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- if contains $name .Release.Name }}
{{- .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}
{{- end }}

{{/*
Chart label
*/}}
{{- define "rideflow-saas.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Common labels
*/}}
{{- define "rideflow-saas.labels" -}}
helm.sh/chart: {{ include "rideflow-saas.chart" . }}
{{ include "rideflow-saas.selectorLabels" . }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/part-of: rideflow
{{- end }}

{{/*
Selector labels
*/}}
{{- define "rideflow-saas.selectorLabels" -}}
app.kubernetes.io/name: {{ include "rideflow-saas.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}
