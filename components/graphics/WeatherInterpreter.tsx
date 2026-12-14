"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import type { WeatherData } from "@/lib/FetchingSensorData"
import { interpretWeather, getActivityRecommendations, type WeatherCondition } from "@/lib/WeatherInterpreter"
import { calculateTHI, getTHIComfort } from "@/lib/ComfortIndex"
import { cn } from "@/lib/utils"
import {
  Sun,
  Cloud,
  CloudFog,
  CloudRain,
  Wind,
  Snowflake,
  ThermometerSun,
  CloudSun,
  Thermometer,
  type LucideIcon,
} from "lucide-react"

// Tailwind safelist agar kelas warna dari ComfortIndex tidak terpurge
// Jangan hapus meski tidak dipakai langsung.
const COMFORT_COLOR_SAFELIST =
  "text-green-500 text-yellow-500 text-orange-500 text-red-500 text-red-600 text-purple-600"

interface WeatherInterpretationProps {
  data: WeatherData
}

export default function WeatherInterpretation({ data }: WeatherInterpretationProps) {
  const [interpretation, setInterpretation] = useState<WeatherCondition | null>(null)
  const [recommendations, setRecommendations] = useState<string[]>([])
  const [humidexValue, setHumidexValue] = useState<number | null>(null)
  const [humidexComfort, setHumidexComfort] = useState<{ level: string; description: string; color: string } | null>(
    null,
  )

  useEffect(() => {
    const timestamps = data?.timestamps ?? []
    const temperatures = data?.temperatures ?? []
    const humidity = data?.humidity ?? []
    const pressure = data?.pressure ?? []

    const minLen = Math.min(timestamps.length, temperatures.length, humidity.length, pressure.length)
    if (minLen > 0) {
      const latestIndex = minLen - 1
      const temperature = Number(temperatures[latestIndex])
      const rh = Number(humidity[latestIndex])
      const press = Number(pressure[latestIndex])
      const rainRate = Number(data?.rainrate?.[latestIndex] ?? 0)

      if (!Number.isFinite(temperature) || !Number.isFinite(rh) || !Number.isFinite(press)) {
        return
      }

      // Interpret the weather
      const weatherInterpretation = interpretWeather(temperature, rh, press, Number.isFinite(rainRate) ? rainRate : 0)
      setInterpretation(weatherInterpretation)

      // Get activity recommendations
      const activityRecommendations = getActivityRecommendations(temperature, rh, Number.isFinite(rainRate) ? rainRate : 0)
      setRecommendations(activityRecommendations)

      // Calculate THI (comfort index)
      const thi = calculateTHI(temperature, rh)
      setHumidexValue(thi)
      setHumidexComfort(getTHIComfort(thi))
    }
  }, [data])

  if (!interpretation || !humidexComfort) return null

  // Resolve Lucide component (supports direct component or legacy string name)
  const getIconComponent = (iconValue: LucideIcon | string): LucideIcon => {
    if (typeof iconValue !== "string") return iconValue
    switch (iconValue) {
      case "sun":
        return Sun
      case "cloud":
        return Cloud
      case "cloud-fog":
        return CloudFog
      case "cloud-rain":
        return CloudRain
      case "wind":
        return Wind
      case "snowflake":
        return Snowflake
      case "thermometer-sun":
        return ThermometerSun
      case "cloud-sun":
        return CloudSun
      default:
        return Cloud
    }
  }

  const IconComponent = getIconComponent(interpretation.icon)

  return (
    <Card className="border-2 border-primary/20 shadow-md mb-6">
      <CardHeader className="pb-2">
        <CardTitle className="text-xl flex items-center gap-2">
          <IconComponent className={cn("h-5 w-5", interpretation.color)} />
          Weather Analysis
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Weather Condition */}
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              <Badge variant="outline" className={cn("text-sm font-medium", interpretation.color)}>
                {interpretation.condition}
              </Badge>
            </div>
            <p className="text-muted-foreground">{interpretation.description}</p>
          </div>

          {/* THI Comfort Index */}
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              <Thermometer className={cn("h-4 w-4", humidexComfort.color)} />
              <h3 className="text-sm font-semibold">Thermal Comfort Index</h3>
            </div>
            <div className="flex items-center gap-2 mb-2">
              <Badge variant="outline" className={cn("text-sm font-medium", humidexComfort.color)}>
                {humidexValue}° - {humidexComfort.level}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">{humidexComfort.description}</p>
            <p className="text-xs text-muted-foreground mt-1">
              THI measures how hot it feels by combining temperature and humidity effects on the human body.
            </p>
          </div>

          {/* Recommendations */}
          {recommendations.length > 0 && (
            <div className="flex-1">
              <h4 className="text-sm font-semibold mb-2">Recommendations:</h4>
              <ul className="text-sm text-muted-foreground space-y-1">
                {recommendations.map((recommendation, index) => (
                  <li key={index} className="flex items-start">
                    <span className="mr-2">•</span>
                    <span>{recommendation}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
