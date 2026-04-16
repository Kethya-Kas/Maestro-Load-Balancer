//go:build onnx

// This file is compiled only with: go build -tags onnx ./...
//
// Prerequisites:
//   1. Install the ONNX Runtime shared library (e.g. libonnxruntime.so / onnxruntime.dll).
//   2. Add the Go binding to go.mod:
//        go get github.com/yalue/onnxruntime_go
//   3. Set env vars:
//        ORT_LIB_PATH  — path to the .so / .dll  (default: /usr/lib/libonnxruntime.so)
//        ONNX_MODEL_PATH — path to champion.onnx (default: models/champion.onnx)
//        USE_ONNX=true — enable the ONNX inference path at runtime

package main

import (
	"fmt"
	"log"
	"os"
	"sync"

	ort "github.com/yalue/onnxruntime_go"
)

var (
	onnxOnce    sync.Once
	onnxSession *ort.DynamicAdvancedSession
	onnxInitErr error
)

func useONNX() bool {
	return os.Getenv("USE_ONNX") == "true"
}

func initONNXOnce() error {
	onnxOnce.Do(func() {
		libPath := os.Getenv("ORT_LIB_PATH")
		if libPath == "" {
			libPath = "/usr/lib/libonnxruntime.so"
		}
		ort.SetSharedLibraryPath(libPath)
		if err := ort.InitializeEnvironment(); err != nil {
			onnxInitErr = fmt.Errorf("ort init: %w", err)
			return
		}

		modelPath := os.Getenv("ONNX_MODEL_PATH")
		if modelPath == "" {
			modelPath = "models/champion.onnx"
		}

		session, err := ort.NewDynamicAdvancedSession(
			modelPath,
			[]string{"float_input"},
			[]string{"variable"},
			nil,
		)
		if err != nil {
			onnxInitErr = fmt.Errorf("ort session: %w", err)
			return
		}
		onnxSession = session
		log.Printf("ONNX champion model loaded from %s", modelPath)
	})
	return onnxInitErr
}

// predictONNX runs a single inference against the loaded champion ONNX model.
func predictONNX(cpu, queue, mem, stor float64) (float64, error) {
	if err := initONNXOnce(); err != nil {
		return 0, err
	}
	if onnxSession == nil {
		return 0, fmt.Errorf("ONNX session not initialised")
	}

	inputData := []float32{float32(cpu), float32(queue), float32(mem), float32(stor)}
	inputTensor, err := ort.NewTensor(ort.NewShape(1, 4), inputData)
	if err != nil {
		return 0, fmt.Errorf("input tensor: %w", err)
	}
	defer inputTensor.Destroy()

	outputTensor, err := ort.NewEmptyTensor[float32](ort.NewShape(1, 1))
	if err != nil {
		return 0, fmt.Errorf("output tensor: %w", err)
	}
	defer outputTensor.Destroy()

	if err = onnxSession.Run(
		[]ort.ArbitraryTensor{inputTensor},
		[]ort.ArbitraryTensor{outputTensor},
	); err != nil {
		return 0, fmt.Errorf("ort run: %w", err)
	}

	data := outputTensor.GetData()
	if len(data) == 0 {
		return 0, fmt.Errorf("empty output tensor")
	}
	return float64(data[0]), nil
}
