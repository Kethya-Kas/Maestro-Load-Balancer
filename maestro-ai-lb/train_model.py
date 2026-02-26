#!/usr/bin/env python3
"""
Train an XGBoost model for the Maestro AI Load Balancer

This script:
1. Generates synthetic training data
2. Trains an XGBoost regressor
3. Saves the model for Go integration
4. Evaluates performance

Usage:
    python train_model.py
"""

import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_squared_error, r2_score
import matplotlib.pyplot as plt

def generate_synthetic_data(n_samples=10000):
    """
    Generate synthetic training data that simulates server behavior
    
    Features:
    - CPU usage (0-1)
    - Queue depth (0-100)
    - Memory usage (0-1)
    - Storage usage (0-1)
    
    Target:
    - Latency in milliseconds
    """
    print(f"Generating {n_samples} synthetic training samples...")
    
    np.random.seed(42)
    
    # Generate features
    cpu = np.random.beta(2, 5, n_samples)  # Most values between 0.2-0.6
    queue_depth = np.random.poisson(5, n_samples)  # Average queue of 5
    memory = np.random.beta(2, 5, n_samples)
    storage = np.random.uniform(0.3, 0.7, n_samples)
    
    # Generate realistic latency based on features
    # Base latency
    latency = 20.0
    
    # CPU impact (exponential - high CPU drastically increases latency)
    latency += cpu * 150 + (cpu ** 2) * 100
    
    # Queue impact (linear with some randomness)
    latency += queue_depth * 8 + np.random.normal(0, 2, n_samples)
    
    # Memory impact (moderate)
    latency += memory * 40 + (memory ** 2) * 30
    
    # Storage impact (minimal)
    latency += storage * 15
    
    # Add some noise to make it realistic
    latency += np.random.normal(0, 10, n_samples)
    
    # Ensure no negative latencies
    latency = np.maximum(latency, 10)
    
    # Create DataFrame
    data = pd.DataFrame({
        'cpu': cpu,
        'queue_depth': queue_depth,
        'memory': memory,
        'storage': storage,
        'latency': latency
    })
    
    print(f"✓ Generated {len(data)} samples")
    print(f"  Latency range: {latency.min():.2f}ms - {latency.max():.2f}ms")
    print(f"  Mean latency: {latency.mean():.2f}ms")
    
    return data

def train_model(data):
    """
    Train XGBoost model on the data
    """
    print("\nTraining XGBoost model...")
    
    # Split features and target
    X = data[['cpu', 'queue_depth', 'memory', 'storage']]
    y = data['latency']
    
    # Split into train/test
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42
    )
    
    # Train XGBoost model
    model = xgb.XGBRegressor(
        n_estimators=100,
        max_depth=6,
        learning_rate=0.1,
        subsample=0.8,
        colsample_bytree=0.8,
        random_state=42,
        objective='reg:squarederror'
    )
    
    model.fit(
        X_train, y_train,
        eval_set=[(X_test, y_test)],
        verbose=False
    )
    
    # Evaluate
    y_pred_train = model.predict(X_train)
    y_pred_test = model.predict(X_test)
    
    train_rmse = np.sqrt(mean_squared_error(y_train, y_pred_train))
    test_rmse = np.sqrt(mean_squared_error(y_test, y_pred_test))
    train_r2 = r2_score(y_train, y_pred_train)
    test_r2 = r2_score(y_test, y_pred_test)
    
    print(f"\n✓ Model trained successfully!")
    print(f"  Train RMSE: {train_rmse:.2f}ms")
    print(f"  Test RMSE:  {test_rmse:.2f}ms")
    print(f"  Train R²:   {train_r2:.4f}")
    print(f"  Test R²:    {test_r2:.4f}")
    
    return model, X_test, y_test, y_pred_test

if __name__ == '__main__':
    data = generate_synthetic_data()
    train_model(data)
